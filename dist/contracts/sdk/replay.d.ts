import type { ChainEvent, MatchId } from "../../indexer/api.ts";
export declare const PRIZE_KINDS: readonly ["tokens", "nft", "mint"];
export type Prize = {
    kind: (typeof PRIZE_KINDS)[number];
    contract: string;
    value: bigint;
    count: number;
};
export declare const lineOf: (prizes: readonly {
    count: number;
}[], entry: number) => number;
export type PoolCreated = {
    type: "PoolCreated";
    pool: bigint;
    winners: number;
};
export type PoolOpened = {
    type: "PoolOpened";
    pool: bigint;
    prizes: Prize[];
};
export type Credit = {
    type: "TicketsCredited";
    pool: bigint;
    player: string;
    balance: number;
};
export type Action = {
    type: "ActionQueued";
    pool: bigint;
    id: bigint;
    player: string;
    kind: "strike" | "keep";
    block: number;
    autoKeep: boolean;
    tickets: number;
};
export type Settled = {
    type: "ActionSettled";
    pool: bigint;
    id: bigint;
    player: string;
    entry: number;
    kept: boolean;
};
export type Delivered = {
    type: "PrizeDelivered";
    pool: bigint;
    player: string;
    entry: number;
    tokenId: bigint;
};
export type PoolEvent = PoolCreated | PoolOpened | Credit | Action | Settled | Delivered;
export type Player = {
    tickets: number;
    escrow: number | null;
    kept: number | null;
    delivered: boolean;
    tokenId: bigint | null;
};
export type Replay = {
    pool: bigint;
    created: boolean;
    winners: number;
    prizes: Prize[];
    actions: Action[];
    settlements: Settled[];
    deck: number[];
    players: Map<string, Player>;
    results: Map<bigint, number>;
    cursor: bigint;
    queued: bigint;
    settled: bigint;
    waitingForBlock: number | null;
};
/** Owned mutable accumulator; retain it between canonical event batches. */
export declare function createReplay(pool: bigint): Replay;
/**
 * Mutates and returns state. Supply only new, canonical, deduplicated events.
 * Empty batches resume pending actions when their sealed hashes become available.
 * On contradictory evidence discard the state; on a reorg rebuild from canonical history.
 */
export declare function applyEvents(state: Replay, events: readonly PoolEvent[], blockHashes: ReadonlyMap<number, string>): Replay;
export type Striker = {
    open: boolean;
    tickets: number;
    free: number;
    struck?: boolean;
};
export declare const strikeRule: ({ open, tickets, free, struck }: Striker) => "pool not open" | "no tickets" | "no alternate entry" | {
    left: number;
};
export declare const keepRule: ({ tickets, struck }: Striker) => "nothing to keep" | null;
export declare const remainingOf: ({ prizes, deck }: Replay) => number[];
/** Full replay uses the same transition as incremental updates. */
export declare function replay(events: readonly PoolEvent[], blockHashes: ReadonlyMap<number, string>, poolId: bigint): Replay;
export type RawEvent = {
    from_address: string;
    keys: string[];
    data: string[];
};
export declare const SETTLE_BLOCKS = 10;
export declare const names: PoolEvent["type"][];
export declare function decodeEvent(event: RawEvent, gacha: string): PoolEvent | null;
export declare const sealedHash: (x: any) => string | null;
export type PoolView = ReturnType<typeof poolView>;
export declare function poolView(rows: readonly ChainEvent[], gacha: string, match: MatchId, player: string): {
    tickets: number;
    remaining: number[];
    escrow: {
        entry: number;
        line: number;
        prize: Prize;
    } | null;
    kept: {
        delivered: boolean;
        tokenId: bigint | null;
        entry: number;
        line: number;
        prize: Prize;
    } | null;
    count: number;
    last: bigint;
    cursor: bigint;
    ahead: number;
    mintsAt: number;
};
