import { hash, shortString } from "starknet";
export const VIRTUAL_UNIT = 10n ** 18n;
export const TICKET_CAP = 10n;
const MAX_U256 = (1n << 256n) - 1n;
function uint(value) {
    if (value < 0n || value > MAX_U256)
        throw new RangeError("u256 overflow");
    return value;
}
export function seedAmounts(funding, input) {
    uint(funding);
    if (funding === 0n ||
        input.length < 2 ||
        input.length > 8 ||
        input.some((w) => w < 0n || w > 0xffffffffn))
        throw new RangeError("invalid seed");
    let weights = [...input];
    if (weights.length === 3 && weights[2] === 0n) {
        const scaled = (w) => {
            const n = (w || 1n) * 1000n;
            return n > 0xffffffffn ? 0xffffffffn : n;
        };
        weights = [scaled(weights[0]), scaled(weights[1]), 1n];
    }
    const sum = weights.reduce((a, b) => a + b, 0n);
    if (sum === 0n)
        throw new RangeError("zero weights");
    let remaining = funding;
    return weights.map((w, i) => {
        const amount = i === weights.length - 1 ? remaining : uint(funding * w) / sum;
        remaining -= amount;
        return amount;
    });
}
export function quote(stake, numerator, denominator, unit, cap = TICKET_CAP) {
    [stake, numerator, denominator, unit].forEach(uint);
    if (unit === 0n || cap < 1n || cap > 0xffffffffn)
        throw new RangeError("invalid ticket terms");
    const lockedAmount = numerator === 0n ? stake : uint(stake * denominator) / numerator;
    const whole = lockedAmount / unit;
    const baseTickets = lockedAmount === 0n ? 0n : whole < 1n ? 1n : whole > cap ? cap : whole;
    const bonusNumerator = whole >= 1n && whole < cap ? lockedAmount % unit : 0n;
    return { lockedAmount, baseTickets, bonusNumerator, bonusDenominator: unit };
}
export function ticketRoll(locked, random, unit, cap = TICKET_CAP) {
    const q = quote(locked, 1n, 1n, unit, cap);
    return q.baseTickets + (uint(random) % unit < q.bonusNumerator ? 1n : 0n);
}
export function rollRandom(chain, league, match, player, block, blockHash) {
    return BigInt(hash.computePoseidonHashOnElements([
        shortString.encodeShortString("LEAGUE_TICKET"),
        chain,
        league,
        match,
        player,
        block,
        blockHash,
    ]));
}
export class Felts {
    f;
    i;
    constructor(f, i = 0) {
        this.f = f;
        this.i = i;
    }
    next() {
        if (this.i >= this.f.length)
            throw new Error("view ends too early");
        return BigInt(this.f[this.i++]);
    }
    u256() {
        const low = this.next();
        return low + (this.next() << 128n);
    }
    /** A Cairo ByteArray: full 31-byte words, then the pending word and its length. */
    bytes() {
        const words = Number(this.next());
        let out = "";
        for (let w = 0; w < words; w++)
            out += this.next().toString(16).padStart(62, "0");
        const pending = this.next();
        const length = Number(this.next());
        if (length > 0)
            out += pending.toString(16).padStart(length * 2, "0");
        return new TextDecoder().decode(Uint8Array.from(out.match(/../g) ?? [], (h) => parseInt(h, 16)));
    }
    resolution() {
        return this.next() === 0n ? { kind: "outcome", index: Number(this.next()) } : { kind: "void", reason: this.next() };
    }
    done() {
        if (this.i !== this.f.length)
            throw new Error("view has felts left over");
    }
}
export const hex = (n) => `0x${BigInt(n).toString(16)}`;
export function parseMatch(felts) {
    if (BigInt(felts[0]) !== 0n)
        return null;
    const r = new Felts(withoutResolver(felts.slice(1)));
    const leagueId = Number(r.next());
    const seasonId = r.next();
    const eventName = r.bytes();
    const sponsor = r.next();
    const opensAt = Number(r.next()), closesAt = Number(r.next()), resolveAt = Number(r.next());
    const challengeSeconds = Number(r.next());
    const outcomes = Array.from({ length: Number(r.next()) }, () => ({
        participantId: r.u256(), label: r.bytes(), category: r.bytes(), selectable: r.next() === 1n, seedAmount: r.u256(),
    }));
    const stakeToken = hex(r.next()), stakeAmount = r.u256();
    const tag = Number(r.next());
    let status;
    if (tag <= 2)
        status = { kind: ["draft", "open", "closed"][tag] };
    else if (tag === 3) {
        const revision = r.next();
        const result = r.resolution();
        status = { kind: "pending", revision, result, maturesAt: Number(r.next()) };
    }
    else {
        const result = r.resolution();
        status = { kind: "finalized", result, revision: r.next(), winnerCount: Number(r.next()), finalizedAt: Number(r.next()) };
    }
    const createdAt = Number(r.next());
    const ticketCap = Number(r.next());
    const outcomeCounts = Array.from({ length: Number(r.next()) }, () => Number(r.next()));
    const numerators = Array.from({ length: Number(r.next()) }, () => r.u256());
    const denominator = r.u256();
    const liabilities = Array.from({ length: Number(r.next()) }, () => r.u256());
    const funder = hex(r.next()), sponsorWithdrawn = r.next() === 1n;
    r.done();
    return { leagueId, seasonId, eventName, sponsor, opensAt, closesAt, resolveAt, challengeSeconds, outcomes, stakeToken, stakeAmount, status, createdAt, ticketCap, outcomeCounts, numerators, denominator, liabilities, funder, sponsorWithdrawn };
}
export function parseParticipant(felts) {
    const r = new Felts(felts);
    if (r.next() !== 0n)
        return null;
    const participant = { name: r.bytes(), details: r.bytes() };
    r.done();
    return participant;
}
export const parseParticipantSet = (event) => {
    const keys = new Felts(event.keys.slice(1));
    return { leagueId: Number(keys.next()), participantId: keys.u256(), ...parseParticipant(["0x0", ...event.data]) };
};
export const withoutResolver = (data) => {
    const at = 10 + Number(data[2]);
    return BigInt(data[at]) > 8n ? [...data.slice(0, at), ...data.slice(at + 1)] : [...data];
};
export const parseLeagueCreated = (event) => {
    const data = new Felts([...event.data]);
    const admin = hex(data.next()), collection = hex(data.next()), name = data.bytes();
    return { leagueId: Number(event.keys[1]), admin, collection, name };
};
/** `ILeague.pick_of` answer. */
export function parsePick(felts) {
    const r = new Felts(felts);
    if (r.next() !== 0n)
        return null;
    const outcomeIndex = Number(r.next());
    const stakeAmount = r.u256(), lockedAmount = r.u256();
    const tag = Number(r.next());
    let claim;
    if (tag === 0)
        claim = { kind: "unclaimed" };
    else if (tag === 1)
        claim = { kind: "rollPending", entropyBlock: Number(r.next()) };
    else {
        const result = Number(r.next());
        claim = { kind: "settled", result: result === 0 ? { kind: "won", amount: r.u256(), tickets: Number(r.next()) } : result === 1 ? { kind: "refunded", amount: r.u256() } : { kind: "lost" } };
    }
    r.done();
    return { outcomeIndex, stakeAmount, lockedAmount, claim };
}
