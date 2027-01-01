import { type Call } from "./calls.ts";
import { type Action } from "./replay.ts";
export declare const MAX_SETTLES = 3;
declare const SETTLE: bigint;
export { SETTLE };
export declare const settlePools: (calls: Call[], gacha: string) => string[];
export declare function withSettles(calls: Call[], gacha: string, pool: string, block: number, waiting: Pick<Action, "kind" | "block">[]): Call[];
