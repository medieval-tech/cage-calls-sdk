import { ec, hash, shortString } from "starknet";
import { moveMethods } from "./migration.js";
import { curatorMethods } from "./amma.js";
import { webauthnSignerFelts } from "./passkey.js";
export const SESSION_SECONDS = 30 * 86_400;
const methodsOf = (d) => [...d.tokens.map((token) => [token, "approve"]), [d.calls, "faucet"], [d.league, "pick"], [d.league, "claim"], [d.league, "settle_claim"], [d.league, "redeem_snapshot"],
    [d.gacha, "strike"], [d.gacha, "keep"], [d.gacha, "settle"], [d.gacha, "deliver"], ...moveMethods(d), ...curatorMethods(d), ...OPERATOR_METHODS.map((m) => [d.league, m])];
const OPERATOR_METHODS = ["register_participant", "update_participant", "create_match", "open_picks", "close_picks", "propose_result", "finalize_result", "cancel_match", "open_pool", "withdraw_sponsor"];
const { poseidonHash, poseidonHashMany } = ec.starkCurve, selector = (name) => BigInt(hash.getSelectorFromName(name)), short = (t) => BigInt(shortString.encodeShortString(t)), hex = (v) => `0x${v.toString(16)}`;
const SESSION_TYPE = selector('"Session"("Expires At":"timestamp","Allowed Methods":"merkletree","Metadata":"string","Session Key":"felt")'), METHOD_TYPE = selector('"Allowed Method"("Contract Address":"ContractAddress","selector":"selector")');
const DOMAIN_TYPE = selector('"StarknetDomain"("name":"shortstring","version":"shortstring","chainId":"shortstring","revision":"shortstring")');
const pair = (a, b) => (b === undefined ? a : a < b ? poseidonHash(a, b) : poseidonHash(b, a));
const above = (nodes) => Array.from({ length: Math.ceil(nodes.length / 2) }, (_, i) => pair(nodes[2 * i], nodes[2 * i + 1]));
const rootOf = (nodes) => (nodes.length === 1 ? nodes[0] : rootOf(above(nodes)));
const proofOf = (nodes, i) => (nodes.length === 1 ? [] : [...nodes.slice(i ^ 1, (i ^ 1) + 1), ...proofOf(above(nodes), i >> 1)]);
const trees = new Map();
export function methodTree(contracts) {
    const named = methodsOf(contracts).map(([to, m]) => [BigInt(to), m]), key = named.join();
    if (!trees.has(key)) {
        const methods = named.map(([to, m]) => [to, selector(m)]), leaves = methods.map((m) => poseidonHashMany([METHOD_TYPE, ...m]));
        trees.set(key, { methods, leaves, root: rootOf(leaves) });
    }
    return trees.get(key);
}
const indexOf = (contracts, c) => methodTree(contracts).methods.findIndex(([to, m]) => to === BigInt(c.to) && m === BigInt(c.selector));
export const inSession = (contracts, c) => indexOf(contracts, c) >= 0;
export function sessionOf(chainId, account, contracts, expiresAt, sessionPub) {
    const { leaves, root } = methodTree(contracts);
    const session = { expiresAt: BigInt(expiresAt), allowedMethodsRoot: root, metadataHash: 0n, sessionKeyGuid: keyGuid(sessionPub) };
    const domain = poseidonHashMany([DOMAIN_TYPE, short("SessionAccount.session"), short("1"), short(chainId), 1n]);
    const proofFor = (c) => {
        const i = indexOf(contracts, c);
        if (i < 0)
            throw new Error("this call is not a play-session method");
        return proofOf(leaves, i);
    };
    return { session, hash: hex(poseidonHashMany([short("StarkNet Message"), domain, BigInt(account), poseidonHashMany([SESSION_TYPE, ...Object.values(session)])])), proofFor };
}
export const sessionMessage = (execHash, sessionHash, cacheOwnerGuid) => hex(poseidonHashMany([BigInt(execHash), BigInt(sessionHash), cacheOwnerGuid]));
export const keyGuid = (publicKey) => poseidonHash(short("Starknet Signer"), BigInt(publicKey));
export const webauthnGuid = (felts) => poseidonHashMany([short("Webauthn Signer"), ...felts.map(BigInt)]);
export const passkeyGuid = (o) => webauthnGuid(webauthnSignerFelts(o));
