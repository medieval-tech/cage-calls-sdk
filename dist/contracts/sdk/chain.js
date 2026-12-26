import { RpcProvider, config } from "starknet";
export const PRE_CONFIRMED = "pre_confirmed";
export const CHAIN_METHODS = ["starknet_blockNumber", "starknet_call", "starknet_getBlockWithTxHashes", "starknet_getEvents", "starknet_getTransactionReceipt"];
export const CHAIN_READS = ["action", "balance_of", "get_escape_and_status", "get_guardians_guids", "get_owners_guids", "is_session_revoked", "is_valid_outside_execution_nonce", "next_faucet_at", "owner_of", "pool", "supports_interface"];
const viewOf = (r) => (typeof r?.block_number === "number" ? { block: r.block_number, txs: new Set((r.transactions ?? [r.transaction_hash]).map(BigInt)) } : null);
export function steadyViews(fetcher) {
    let seen = { block: 0, txs: new Set() };
    const older = (v) => v.block < seen.block || (v.block === seen.block && [...seen.txs].some((t) => !v.txs.has(t)));
    const saw = (v) => { seen = v.block > seen.block ? v : v.block === seen.block ? { block: v.block, txs: new Set([...seen.txs, ...v.txs]) } : seen; };
    const send = (input, init) => (fetcher ?? config.get("fetch") ?? fetch)(input, init);
    return async (input, init) => {
        const text = typeof init?.body === "string" ? init.body : "", body = text.startsWith("{") ? JSON.parse(text) : null;
        if (!body || !text.includes(`"${PRE_CONFIRMED}"`)) {
            const res = await send(input, init);
            const r = body?.method === "starknet_getTransactionReceipt" ? (await res.clone().json().catch(() => null))?.result : undefined, v = r?.transaction_hash ? viewOf({ ...r, transactions: undefined }) : null;
            if (v)
                saw(v);
            return res;
        }
        const batch = JSON.stringify([{ jsonrpc: "2.0", id: "view", method: "starknet_getBlockWithTxHashes", params: { block_id: PRE_CONFIRMED } }, body]);
        for (let i = 1; i <= 10; i++) {
            const json = (await (await send(input, { ...init, body: batch })).json()), all = Array.isArray(json) ? json : [];
            const v = viewOf(all.find((x) => x.id === "view")?.result), mine = all.find((x) => x.id === body.id);
            if (mine && v && !older(v)) {
                saw(v);
                return Response.json(mine);
            }
            await new Promise((r) => setTimeout(r, 300));
        }
        throw new Error("the RPC kept answering from a pre-confirmed block older than one already read, or without saying which block it read");
    };
}
export const KEY_FILE = "~/.config/cagecalls/alchemy.env";
export function rpcUrl(rpc, key) {
    if (!rpc.endsWith("/"))
        throw new Error(`a deployment's rpc is the endpoint without its key and ends in /: ${rpc}`);
    if (!key || !/^[\w-]+$/.test(key))
        throw new Error(`ALCHEMY_KEY is missing: a live run reads it from ${KEY_FILE} (ALCHEMY_KEY=..., mode 600); tests take a fake upstream`);
    return rpc + key;
}
export const chainReader = (nodeUrl, baseFetch) => new RpcProvider({ nodeUrl, blockIdentifier: PRE_CONFIRMED, baseFetch: steadyViews(baseFetch) });
