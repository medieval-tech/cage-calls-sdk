import { hash } from "starknet";
import { MAX_CALLS, call, entrypointOf, leagueCalls } from "./calls.js";
export const MOVE_READS = ["escrowed_token", "get_owned_relics", "legacy_gacha", "linked", "max_migration_batch_size", "owner_of", "snapshot_credit", "snapshot_redeemed"];
import { hex, limbs, u256 } from "./league.js";
const pair = (n) => limbs(BigInt(n)).map(hex);
export const moveMethods = (d) => ["link", "migrate_relics"].map((method) => [d.relic, method]);
export const moveCalls = (relic) => ({
    link: (old, destination, signature) => call(relic, "link", [old, destination, signature.length, ...signature]),
    migrateRelics: (old, tokenIds) => call(relic, "migrate_relics", [old, tokenIds.length, ...tokenIds.flatMap((t) => limbs(BigInt(t)))]),
});
export const consentText = "Permanently send all current and future relics owned by this account to the destination below. This link cannot be changed.";
export const linkTypedData = ({ chainId, relic }, old, destination) => ({
    types: {
        StarknetDomain: ["name", "version", "chainId", "revision"].map((name) => ({ name, type: "shortstring" })),
        RelicMigration: [{ name: "Authorization", type: "string" }, ...["Old account", "Destination", "Relic contract"].map((name) => ({ name, type: "ContractAddress" }))],
    },
    primaryType: "RelicMigration",
    domain: { name: "CageCalls Relic Migration", version: "2", chainId, revision: "1" },
    message: { Authorization: consentText, "Old account": old, Destination: destination, "Relic contract": relic },
});
export const signInTypedData = (chainId, site, controller, challenge) => ({
    types: { StarknetDomain: ["name", "version", "chainId", "revision"].map((name) => ({ name, type: "shortstring" })), SignIn: [{ name: "Site", type: "string" }, { name: "Controller", type: "ContractAddress" }, { name: "Challenge", type: "string" }] },
    primaryType: "SignIn",
    domain: { name: "CageCalls Sign In", version: "1", chainId, revision: "1" },
    message: { Site: site, Controller: controller, Challenge: challenge },
});
export const controllerMessages = (chainId) => [linkTypedData({ chainId, relic: "0x0" }, "0x0", "0x0"), signInTypedData(chainId, "", "0x0", "")].map(({ message: _, ...policy }) => policy);
export function moverCalls(relic, old, held, escrowed, batch = 100) {
    const tokens = [...held, ...escrowed], calls = [];
    for (let i = 0; i < tokens.length; i += batch)
        calls.push(moveCalls(relic).migrateRelics(old, tokens.slice(i, i + batch)));
    return calls;
}
export async function eventKeys(chain, address, keys, from, to = "latest") {
    if (!Number.isSafeInteger(from) || from <= 0)
        throw new Error(`event read on ${address} needs the contract's first block from the deployment file`);
    const found = [];
    for (let token, first = true; first || token; first = false) {
        const page = await chain.getEvents({ address, keys, from_block: { block_number: from }, to_block: to, chunk_size: 1000, continuation_token: token });
        found.push(...page.events.map((e) => e.keys));
        token = page.continuation_token;
    }
    return found;
}
export async function migrationCalls(chain, deployment, old, destination, signature) {
    const league = deployment.league;
    const read = async (contractAddress, entrypoint, args = []) => (await chain.callContract({ contractAddress, entrypoint, calldata: args.map(hex) })).map(String);
    const relic = hex(deployment.relic), linked = BigInt((await read(relic, "linked", [old]))[0]);
    if (linked !== 0n && linked !== BigInt(destination))
        throw new Error("old account is linked to another destination");
    const held = [];
    for (let cursor = 0n, first = true; first || cursor !== 0n; first = false) {
        const page = await read(relic, "get_owned_relics", [old, ...pair(cursor), 200n, 20n]);
        let p = 1;
        for (let row = 0; row < Number(page[0]); row++) {
            held.push(u256(page, p).toString());
            p += 45;
            p += Number(page[p]) + 3;
            p += Number(page[p]) + 3;
        }
        cursor = u256(page, p);
    }
    const gacha = BigInt((await read(relic, "legacy_gacha"))[0]), escrowed = [];
    const struck = gacha === 0n ? [] : await eventKeys(chain, hex(gacha), [[hash.getSelectorFromName("Struck")], [], [], [hex(old)]], deployment.legacyGachaFromBlock);
    for (const fight of new Set(struck.map((k) => u256(k, 1)))) {
        const token = u256(await read(hex(gacha), "escrowed_token", [...pair(fight), old]), 0);
        if (token !== 0n && BigInt((await read(relic, "owner_of", pair(token)))[0]) === gacha)
            escrowed.push(token.toString());
    }
    const redeem = [];
    for (const fight of new Set((await eventKeys(chain, league, [[hash.getSelectorFromName("SnapshotCredited")], [hex(old)]], deployment.fromBlock)).map((k) => BigInt(k[2]))))
        if (BigInt((await read(league, "snapshot_redeemed", [fight, old]))[0]) === 0n)
            redeem.push(fight);
    return buttonBatches({ relic, league, old, destination, signature, linked: linked !== 0n, redeem, held, escrowed, batch: Number((await read(relic, "max_migration_batch_size"))[0]) });
}
export async function waiting(chain, league, batches) {
    const calls = batches.flat(), of = (name) => calls.filter((c) => entrypointOf(c) === name);
    const credits = await Promise.all(of("redeem_snapshot").map((c) => chain.callContract({ contractAddress: league, entrypoint: "snapshot_credit", calldata: c.calldata })));
    return { relics: of("migrate_relics").reduce((n, c) => n + Number(BigInt(c.calldata[1])), 0), tickets: credits.reduce((n, r) => n + Number(BigInt(r[0])), 0) };
}
export function buttonBatches(p) {
    const first = [...(p.linked ? [] : [moveCalls(p.relic).link(p.old, p.destination, p.signature)]), ...p.redeem.map((f) => leagueCalls(p.league).redeemSnapshot(f, p.old))];
    return [...Array.from({ length: Math.ceil(first.length / MAX_CALLS) }, (_, i) => first.slice(i * MAX_CALLS, (i + 1) * MAX_CALLS)), ...moverCalls(p.relic, p.old, p.held, p.escrowed, p.batch).map((call) => [call])];
}
