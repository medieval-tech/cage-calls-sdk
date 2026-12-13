import { hash, shortString } from "starknet";
const address = (value) => `0x${BigInt(value).toString(16)}`;
function drawIndex(blockHash, pool, action, player, size) {
    if (size <= 0)
        throw new Error("Empty deck");
    const seed = hash.computePoseidonHashOnElements([
        shortString.encodeShortString("CAGECALLS_GACHA"),
        blockHash,
        pool,
        action,
        player,
    ]);
    return Number(BigInt(seed) % BigInt(size));
}
/** Owned mutable accumulator; retain it between canonical event batches. */
export function createReplay(pool) {
    return {
        pool,
        created: false,
        opened: false,
        counts: [],
        minted: new Map(),
        deck: [],
        actions: [],
        settlements: [],
        players: new Map(),
        results: new Map(),
        cursor: 0n,
        queued: 0n,
        settled: 0n,
        waitingForBlock: null,
    };
}
/**
 * Mutates and returns state. Supply only new, canonical, deduplicated events.
 * Empty batches resume pending actions when their sealed hashes become available.
 * On contradictory evidence discard the state; on a reorg rebuild from canonical history.
 */
export function applyEvents(state, events, blockHashes) {
    const player = (key) => {
        key = address(key);
        let p = state.players.get(key);
        if (!p) {
            p = { tickets: 0, escrow: null, kept: null };
            state.players.set(key, p);
        }
        return p;
    };
    for (const event of events) {
        if (event.pool !== state.pool)
            continue;
        if (event.type === "PoolCreated") {
            if (state.created)
                throw new Error("Duplicate PoolCreated event");
            const { winners, counts } = event;
            if (counts.length !== 7 ||
                counts.some((c) => !Number.isSafeInteger(c) || c < 0) ||
                counts.reduce((a, b) => a + b, 0) !== winners)
                throw new Error("Invalid deck counts");
            state.counts = [...counts];
            state.created = true;
            continue;
        }
        if (!state.created)
            throw new Error("Expected PoolCreated before pool events");
        if (event.type === "PoolOpened") {
            if (state.opened)
                throw new Error("Duplicate PoolOpened event");
            if (event.definitions.length !== 7 ||
                event.definitions.some((id) => id <= 0n))
                throw new Error("Invalid definitions");
            state.counts.forEach((count, rarity) => {
                for (let i = 0; i < count; i++)
                    state.deck.push({
                        id: state.deck.length + 1,
                        rarity,
                        definitionId: event.definitions[rarity],
                        tokenId: null,
                    });
            });
            state.opened = true;
            continue;
        }
        if (event.type === "TicketsCredited")
            player(event.player).tickets = event.balance;
        if (event.type === "ActionQueued") {
            if (!state.opened)
                throw new Error("Pool not open");
            if (event.id !== state.queued + 1n)
                throw new Error("Action gap or duplicate");
            state.queued = event.id;
            player(event.player).tickets = event.tickets;
            state.actions.push(event);
        }
        if (event.type === "ActionSettled") {
            if (event.id !== BigInt(state.settlements.length) + 1n)
                throw new Error("Settlement gap or duplicate");
            if (event.id > state.queued)
                throw new Error("Settlement without action");
            state.settlements.push(event);
        }
    }
    const { deck } = state;
    state.waitingForBlock = null;
    while (state.cursor < state.queued) {
        const action = state.actions[Number(state.cursor)];
        const p = player(action.player);
        if (p.kept)
            throw new Error("Action after keep");
        if (action.kind === "strike") {
            const blockHash = blockHashes.get(action.block);
            if (blockHash === undefined) {
                state.waitingForBlock = action.block;
                break;
            }
            const index = drawIndex(blockHash, state.pool, action.id, action.player, deck.length);
            const entry = deck[index];
            const last = deck.pop();
            if (index < deck.length)
                deck[index] = last;
            if (p.escrow)
                deck.push(p.escrow);
            p.escrow = entry;
        }
        if (!p.escrow)
            throw new Error("Keep without escrow");
        state.results.set(action.id, p.escrow);
        if (action.kind === "keep" || action.autoKeep) {
            p.kept = p.escrow;
            p.escrow = null;
        }
        state.cursor = action.id;
    }
    while (state.settled < BigInt(state.settlements.length) &&
        state.settled < state.cursor) {
        const settled = state.settlements[Number(state.settled)];
        const action = state.actions[Number(state.settled)];
        const result = state.results.get(settled.id);
        if (result.id !== settled.entry ||
            result.rarity !== settled.rarity ||
            result.definitionId !== settled.definitionId ||
            address(settled.player) !== address(action.player) ||
            settled.kept !== (action.kind === "keep" || action.autoKeep))
            throw new Error("Settlement differs from replay");
        if (settled.kept) {
            if (settled.tokenId <= 0n ||
                state.minted.has(settled.tokenId) ||
                result.tokenId !== null)
                throw new Error("Duplicate or invalid mint token id");
            state.minted.set(settled.tokenId, settled.entry);
            result.tokenId = settled.tokenId;
        }
        else if (settled.tokenId !== 0n)
            throw new Error("Unkept entry has token id");
        state.settled = settled.id;
    }
    return state;
}
/** Full replay uses the same transition as incremental updates. */
export function replay(events, blockHashes, poolId) {
    const state = applyEvents(createReplay(poolId), events, blockHashes);
    if (!state.created)
        throw new Error("Expected one PoolCreated event");
    return state;
}
export const SETTLE_BLOCKS = 10;
export const names = [
    "PoolCreated",
    "PoolOpened",
    "TicketsCredited",
    "ActionQueued",
    "ActionSettled",
];
const selectors = new Map(names.map((name) => [BigInt(hash.getSelectorFromName(name)), name]));
export function decodeEvent(event, gacha) {
    if (BigInt(event.from_address) !== BigInt(gacha))
        return null;
    const name = selectors.get(BigInt(event.keys[0]));
    const pool = BigInt(event.keys[1]);
    const d = event.data.map(BigInt);
    switch (name) {
        case "PoolCreated":
            return {
                type: name,
                pool,
                winners: Number(d[0]),
                counts: d.slice(2, 2 + Number(d[1])).map(Number),
            };
        case "PoolOpened":
            if (d[1] !== 7n || d.length !== 16)
                throw new Error("Invalid PoolOpened encoding");
            return {
                type: name,
                pool,
                collection: address(event.data[0]),
                definitions: Array.from({ length: 7 }, (_, i) => d[2 + 2 * i] + (d[3 + 2 * i] << 128n)),
            };
        case "TicketsCredited":
            return {
                type: name,
                pool,
                player: address(event.keys[2]),
                balance: Number(d[0]),
            };
        case "ActionQueued":
            return {
                type: name,
                pool,
                id: BigInt(event.keys[2]),
                player: address(event.data[0]),
                kind: d[1] === 0n ? "strike" : "keep",
                block: Number(d[2]),
                autoKeep: d[3] === 1n,
                tickets: Number(d[4]),
            };
        case "ActionSettled":
            if (d.length !== 8)
                throw new Error("Invalid ActionSettled encoding");
            return {
                type: name,
                pool,
                id: BigInt(event.keys[2]),
                player: address(event.data[0]),
                entry: Number(d[1]),
                rarity: Number(d[2]),
                kept: d[3] === 1n,
                definitionId: d[4] + (d[5] << 128n),
                tokenId: d[6] + (d[7] << 128n),
            };
        default:
            return null;
    }
}
/** A pre-confirmed receipt can have a block number without a usable block hash. */
export function sealedReceiptHash(receipt) {
    return receipt.block_number !== undefined &&
        receipt.block_hash &&
        receipt.finality_status !== "PRE_CONFIRMED"
        ? receipt.block_hash
        : null;
}
