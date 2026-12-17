import type { ChainRead } from "./chain.ts";
import type { Call } from "./calls.ts";
export type Queue = {
    block: number;
    ahead: {
        keep: boolean;
        block: number;
    }[];
    more: boolean;
};
export declare const MAX_SETTLES = 3;
export declare const settlePools: (calls: Call[], gacha: string) => string[];
export declare const dueSettles: (q: Queue) => number;
export declare function queueOf(ask: (entrypoint: ChainRead, ...calldata: string[]) => Promise<string[]>, pool: string): Promise<Omit<Queue, "block">>;
export declare function withSettles(calls: Call[], gacha: string, pool: string, q: Queue): Call[];
