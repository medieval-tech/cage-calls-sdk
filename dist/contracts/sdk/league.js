import { hash, shortString } from "starknet";
export const hex = (n) => `0x${BigInt(n).toString(16)}`;
export const limbs = (value) => [value & ((1n << 128n) - 1n), value >> 128n];
export const pair = (n) => limbs(BigInt(n)).map(hex);
export const bytesOf = (h) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
export const u256 = (felts, i = 0) => BigInt(felts[i]) + (BigInt(felts[i + 1]) << 128n);
export const LEAGUE_SPAN = 1n << 32n;
export const matchIdOf = (league, number) => `${BigInt(league) * LEAGUE_SPAN + BigInt(number)}`;
export const VIRTUAL_UNIT = 10n ** 18n;
export const ODDS_MOVED = "odds moved";
const MAX_U256 = (1n << 256n) - 1n;
function uint(value) {
    if (value < 0n || value > MAX_U256)
        throw new RangeError("u256 overflow");
    return value;
}
const MAX_OUTCOMES = 32;
export function seedAmounts(funding, weights) {
    uint(funding);
    if (funding === 0n || weights.length < 2 || weights.length > MAX_OUTCOMES || weights.some((w) => w < 1n || w > 0xffffffffn))
        throw new RangeError("invalid seed");
    const sum = weights.reduce((a, b) => a + b, 0n);
    let remaining = funding;
    return weights.map((w, i) => {
        const amount = i === weights.length - 1 ? remaining : uint(funding * w) / sum;
        if (amount === 0n)
            throw new RangeError("funding too small for a weight");
        remaining -= amount;
        return amount;
    });
}
export const quote = (stake, numerator, denominator) => uint(uint(stake) * uint(denominator)) / uint(numerator);
export const sideFull = (stake, numerator, denominator, liability) => liability + quote(stake, numerator, denominator) > denominator + stake;
export function ticketsFor(locked, terms) {
    const unit = uint(BigInt(terms.stakeAmount)), cap = BigInt(terms.ticketCap), whole = uint(locked) / unit, least = whole < 1n ? 1n : whole;
    return { base: locked === 0n ? 0n : least > cap ? cap : least, bonus: whole >= 1n && whole < cap ? locked % unit : 0n, unit };
}
export function ticketRoll(locked, random, terms) {
    const { base, bonus, unit } = ticketsFor(locked, terms);
    return base + (uint(random) % unit < bonus ? 1n : 0n);
}
export const rollRandom = (chain, league, match, player, block, blockHash) => BigInt(hash.computePoseidonHashOnElements([shortString.encodeShortString("LEAGUE_TICKET"), chain, league, match, player, block, blockHash]));
export const ticketsKnown = (d, { claim: c, matchId, player, lockedAmount }, terms) => c.kind === "settled" ? (c.result.kind === "won" ? BigInt(c.result.tickets) : 0n) : c.kind === "rollPending" && c.entropyHash ? ticketRoll(BigInt(lockedAmount), rollRandom(shortString.encodeShortString(d.chainId), d.league, BigInt(matchId), player, BigInt(c.entropyBlock), c.entropyHash), terms) : undefined;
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
    int() { return Number(this.next()); }
    bool() { return this.next() === 1n; }
    list(read) { return Array.from({ length: this.int() }, read); }
    bytes() {
        const words = this.int();
        let out = "";
        for (let w = 0; w < words; w++)
            out += this.next().toString(16).padStart(62, "0");
        const pending = this.next();
        const length = this.int();
        if (length > 0)
            out += pending.toString(16).padStart(length * 2, "0");
        return new TextDecoder().decode(bytesOf(out));
    }
    resolution() {
        return this.next() === 0n ? { kind: "outcome", index: this.int() } : { kind: "void", reason: this.next() };
    }
    done() {
        if (this.i !== this.f.length)
            throw new Error("view has felts left over");
    }
}
const statusOf = (r) => {
    const tag = r.int();
    if (tag <= 2)
        return { kind: ["draft", "open", "closed"][tag] };
    if (tag === 3)
        return { kind: "pending", revision: r.next(), result: r.resolution(), maturesAt: r.int() };
    return { kind: "finalized", result: r.resolution(), revision: r.next(), winnerCount: r.int(), finalizedAt: r.int() };
};
export function parseMatch(felts) {
    const r = new Felts(felts);
    if (r.next() !== 0n)
        return null;
    const match = {
        seasonId: r.next(), eventName: r.bytes(), title: r.bytes(), opensAt: r.int(), closesAt: r.int(), challengeSeconds: r.int(),
        outcomes: r.list(() => ({ participantId: r.u256(), label: r.bytes(), seedAmount: r.u256() })),
        stakeToken: hex(r.next()), stakeAmount: r.u256(), ticketCap: r.int(),
        status: statusOf(r), createdAt: r.int(), outcomeCounts: r.list(() => r.int()), numerators: r.list(() => r.u256()), denominator: r.u256(), liabilities: r.list(() => r.u256()),
        funder: hex(r.next()), sponsorWithdrawn: r.bool(),
    };
    r.done();
    return match;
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
    return { leagueId: keys.int(), participantId: keys.u256(), ...parseParticipant(["0x0", ...event.data]) };
};
export function parsePick(felts) {
    const r = new Felts(felts);
    if (r.next() !== 0n)
        return null;
    const outcomeIndex = r.int();
    const stakeAmount = r.u256(), lockedAmount = r.u256();
    const tag = r.int();
    let claim;
    if (tag === 0)
        claim = { kind: "unclaimed" };
    else if (tag === 1)
        claim = { kind: "rollPending", entropyBlock: r.int() };
    else {
        const result = r.int();
        claim = { kind: "settled", result: result === 0 ? { kind: "won", amount: r.u256(), tickets: r.int() } : result === 1 ? { kind: "refunded", amount: r.u256() } : { kind: "lost" } };
    }
    r.done();
    return { outcomeIndex, stakeAmount, lockedAmount, claim };
}
