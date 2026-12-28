import { hash } from "starknet";
import { SETTLE_BLOCKS } from "./replay.js";
export const MAX_SETTLES = 3;
const [STRIKE, KEEP, SETTLE] = ["strike", "keep", "settle"].map((n) => BigInt(hash.getSelectorFromName(n)));
const acting = (calls, gacha, kinds) => [...new Set(calls.filter((c) => BigInt(c.to) === BigInt(gacha) && kinds.includes(BigInt(c.selector))).map((c) => c.calldata[0]))];
export const settlePools = (calls, gacha) => acting(calls, gacha, [STRIKE, KEEP]);
export function withSettles(calls, gacha, pool, block, waiting) {
    const settle = (n) => Array.from({ length: n }, () => ({ to: gacha, selector: `0x${SETTLE.toString(16)}`, calldata: [pool] }));
    const early = waiting.findIndex((a) => a.kind === "strike" && block + 1 < a.block + SETTLE_BLOCKS), due = Math.min(early < 0 ? waiting.length : early, MAX_SETTLES);
    return [...settle(due), ...calls, ...settle(acting(calls, gacha, [KEEP]).length && due === waiting.length ? 1 : 0)];
}
