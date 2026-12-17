import { hash } from "starknet";
import { SETTLE_BLOCKS } from "./replay.js";
export const MAX_SETTLES = 3;
const [STRIKE, KEEP, SETTLE] = ["strike", "keep", "settle"].map((n) => BigInt(hash.getSelectorFromName(n)));
const acting = (calls, gacha, kinds) => [...new Set(calls.filter((c) => BigInt(c.to) === BigInt(gacha) && kinds.includes(BigInt(c.selector))).map((c) => c.calldata[0]))];
export const settlePools = (calls, gacha) => acting(calls, gacha, [STRIKE, KEEP]);
export const dueSettles = (q) => {
    let n = 0;
    while (n < Math.min(q.ahead.length, MAX_SETTLES) && (q.ahead[n].keep || q.block + 1 >= q.ahead[n].block + SETTLE_BLOCKS))
        n++;
    return n;
};
export async function queueOf(ask, pool) {
    const p = await ask("pool", pool), head = BigInt(p[4]), waiting = BigInt(p[5]) - head, ids = Array.from({ length: Number(waiting < BigInt(MAX_SETTLES) ? waiting : BigInt(MAX_SETTLES)) }, (_, i) => `0x${(head + 1n + BigInt(i)).toString(16)}`);
    const ahead = await Promise.all(ids.map(async (id) => { const a = await ask("action", pool, id); return { keep: BigInt(a[1]) === 1n, block: Number(BigInt(a[2])) }; }));
    return { ahead, more: waiting > BigInt(MAX_SETTLES) };
}
export function withSettles(calls, gacha, pool, q) {
    const settle = (n) => Array.from({ length: n }, () => ({ to: gacha, selector: `0x${SETTLE.toString(16)}`, calldata: [pool] }));
    const due = dueSettles(q), keeps = acting(calls, gacha, [KEEP]).length > 0;
    return [...settle(due), ...calls, ...settle(keeps && due === q.ahead.length && !q.more ? 1 : 0)];
}
