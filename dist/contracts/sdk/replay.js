import { hash, shortString } from "starknet";
import { Felts, hex } from "./league.js";
export const PRIZE_KINDS = ["tokens", "nft", "mint"];
export const lineOf = (prizes, entry) => { let end = 0; return prizes.findIndex((p) => entry <= (end += p.count)); };
const drawn = new Map();
function drawIndex(blockHash, pool, action, player, size) {
    if (size <= 0)
        throw new Error("Empty deck");
    const seed = [blockHash, pool, action, player], key = seed.join();
    let random = drawn.get(key);
    if (random === undefined)
        drawn.set(key, random = BigInt(hash.computePoseidonHashOnElements([shortString.encodeShortString("CAGECALLS_GACHA"), ...seed])));
    return Number(random % BigInt(size));
}
/** Owned mutable accumulator; retain it between canonical event batches. */
export function createReplay(pool) {
    return { pool, created: false, winners: 0, prizes: [], deck: [], actions: [], settlements: [], players: new Map(), results: new Map(), cursor: 0n, queued: 0n, settled: 0n, waitingForBlock: null };
}
/**
 * Mutates and returns state. Supply only new, canonical, deduplicated events.
 * Empty batches resume pending actions when their sealed hashes become available.
 * On contradictory evidence discard the state; on a reorg rebuild from canonical history.
 */
export function applyEvents(state, events, blockHashes) {
    const player = (key) => {
        key = hex(key);
        let p = state.players.get(key);
        if (!p) {
            p = { tickets: 0, escrow: null, kept: null, delivered: false, tokenId: null };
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
            state.winners = event.winners;
            state.created = true;
            continue;
        }
        if (!state.created)
            throw new Error("Expected PoolCreated before pool events");
        if (event.type === "PoolOpened") {
            if (state.prizes.length)
                throw new Error("Duplicate PoolOpened event");
            if (event.prizes.reduce((n, p) => n + p.count, 0) !== state.winners)
                throw new Error("Not one prize per winner");
            state.prizes = event.prizes;
            state.deck = Array.from({ length: state.winners }, (_, i) => i + 1);
        }
        if (event.type === "TicketsCredited")
            player(event.player).tickets = event.balance;
        if (event.type === "ActionQueued") {
            if (!state.prizes.length)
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
        if (event.type === "PrizeDelivered") {
            const p = player(event.player), prize = state.prizes[lineOf(state.prizes, event.entry)];
            if (!state.settlements.some((s) => s.kept && s.entry === event.entry && BigInt(s.player) === BigInt(event.player)))
                throw new Error("Delivery to another player than the winner");
            if (p.delivered)
                throw new Error("Duplicate delivery");
            if (prize.kind === "mint" ? event.tokenId <= 0n : event.tokenId !== (prize.kind === "nft" ? prize.value : 0n))
                throw new Error("Delivery of another token");
            p.delivered = true;
            p.tokenId = prize.kind === "tokens" ? null : event.tokenId;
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
        if (state.results.get(settled.id) !== settled.entry ||
            BigInt(settled.player) !== BigInt(action.player) ||
            settled.kept !== (action.kind === "keep" || action.autoKeep))
            throw new Error("Settlement differs from replay");
        state.settled = settled.id;
    }
    return state;
}
export const strikeRule = ({ open, tickets, free, struck }) => (!open ? "pool not open" : tickets < 1 ? "no tickets" : free < 1 ? "no alternate entry" : { left: !struck && free === 1 ? 0 : tickets - 1 });
export const keepRule = ({ tickets, struck }) => (struck && tickets > 0 ? null : "nothing to keep");
export const remainingOf = ({ prizes, deck }) => {
    const left = prizes.map(() => 0);
    for (const entry of deck)
        left[lineOf(prizes, entry)]++;
    return left;
};
/** Full replay uses the same transition as incremental updates. */
export function replay(events, blockHashes, poolId) {
    const state = applyEvents(createReplay(poolId), events, blockHashes);
    if (!state.created)
        throw new Error("Expected one PoolCreated event");
    return state;
}
export const SETTLE_BLOCKS = 10;
const decoders = {
    PoolCreated: (d) => ({ winners: d.int() }),
    PoolOpened: (d) => ({ prizes: d.list(() => ({ kind: PRIZE_KINDS[d.int()], contract: hex(d.next()), value: d.u256(), count: d.int() })) }),
    TicketsCredited: (d, player) => ({ player, balance: d.int() }),
    ActionQueued: (d, id) => ({ id: BigInt(id), player: hex(d.next()), kind: d.int() ? "keep" : "strike", block: d.int(), autoKeep: d.bool(), tickets: d.int() }),
    ActionSettled: (d, id) => ({ id: BigInt(id), player: hex(d.next()), entry: d.int(), kept: d.bool() }),
    PrizeDelivered: (d, player) => ({ player, entry: d.int(), tokenId: d.u256() }),
};
export const names = Object.keys(decoders);
const selectors = new Map(names.map((name) => [BigInt(hash.getSelectorFromName(name)), name]));
export function decodeEvent(event, gacha) {
    const type = selectors.get(BigInt(event.keys[0]));
    if (BigInt(event.from_address) !== BigInt(gacha) || !type)
        return null;
    const data = new Felts(event.data), decoded = { type, pool: BigInt(event.keys[1]), ...decoders[type](data, hex(event.keys[2] ?? 0)) };
    data.done();
    return decoded;
}
export const sealedHash = (x) => (x?.block_hash && (x.finality_status ?? x.status) !== "PRE_CONFIRMED" ? x.block_hash : null);
export function poolView(rows, gacha, match, player) {
    const hashes = new Map(), pool = BigInt(match), events = [];
    for (const row of rows) {
        const e = decodeEvent(row, gacha);
        if (e)
            events.push(e);
        if (e?.type === "ActionQueued" && row.block_hash)
            hashes.set(e.block, row.block_hash);
    }
    const state = applyEvents(createReplay(pool), events, hashes), me = BigInt(player);
    const mine = state.actions.filter((a) => BigInt(a.player) === me), p = state.players.get(hex(me)), last = mine.at(-1)?.id ?? 0n;
    const ahead = state.actions.filter((a) => a.id > state.settled && a.id <= last), mintsAt = Math.max(0, ...ahead.map((a) => (a.kind === "strike" ? a.block + SETTLE_BLOCKS : 0)));
    const at = (entry) => { const line = lineOf(state.prizes, entry); return { entry, line, prize: state.prizes[line] }; };
    return { tickets: p?.tickets ?? 0, remaining: remainingOf(state), escrow: p?.escrow ? at(p.escrow) : null, kept: p?.kept ? { ...at(p.kept), delivered: p.delivered, tokenId: p.tokenId } : null, count: mine.length, last, cursor: state.cursor, ahead: ahead.length, mintsAt };
}
