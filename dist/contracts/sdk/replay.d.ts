export type Entry = {
    id: number;
    rarity: number;
    definitionId: bigint;
    tokenId: bigint | null;
};
export type PoolOpened = {
    type: "PoolOpened";
    pool: bigint;
    collection: string;
    definitions: bigint[];
};
export type PoolCreated = {
    type: "PoolCreated";
    pool: bigint;
    winners: number;
    counts: number[];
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
    rarity: number;
    kept: boolean;
    definitionId: bigint;
    tokenId: bigint;
};
export type PoolEvent = PoolCreated | PoolOpened | Credit | Action | Settled;
export type Player = {
    tickets: number;
    escrow: Entry | null;
    kept: Entry | null;
};
export type Replay = {
    pool: bigint;
    created: boolean;
    opened: boolean;
    counts: number[];
    minted: Map<bigint, number>;
    actions: Action[];
    settlements: Settled[];
    deck: Entry[];
    players: Map<string, Player>;
    results: Map<bigint, Entry>;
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
/** Full replay uses the same transition as incremental updates. */
export declare function replay(events: readonly PoolEvent[], blockHashes: ReadonlyMap<number, string>, poolId: bigint): Replay;
export type RawEvent = {
    from_address: string;
    keys: string[];
    data: string[];
};
export declare const SETTLE_BLOCKS = 10;
export declare const names: readonly ["PoolCreated", "PoolOpened", "TicketsCredited", "ActionQueued", "ActionSettled"];
export declare function decodeEvent(event: RawEvent, gacha: string): PoolEvent | null;
/** A pre-confirmed receipt can have a block number without a usable block hash. */
export declare function sealedReceiptHash(receipt: {
    block_number?: number;
    block_hash?: string;
    finality_status?: string;
}): string | null;
