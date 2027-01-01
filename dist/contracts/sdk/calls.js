import { CallData, byteArray, hash, shortString } from "starknet";
import { hex, limbs } from "./league.js";
import { PRIZE_KINDS } from "./replay.js";
export const selector = (name) => BigInt(hash.getSelectorFromName(name));
const names = new Map();
export const call = (to, entrypoint, args) => {
    const selector = hash.getSelectorFromName(entrypoint);
    names.set(selector, entrypoint);
    return { to, selector, calldata: args.map(hex) };
};
export const entrypointOf = (c) => names.get(c.selector) ?? (() => { throw new Error(`no builder made selector ${c.selector}`); })();
export const MAX_CALLS = 8;
export const text = (s) => CallData.compile(byteArray.byteArrayFromString(s));
const short = (s) => (s ? shortString.encodeShortString(s) : 0);
const participant = (p) => [p.leagueId, ...limbs(p.participantId), ...text(p.name), ...text(p.details)];
export const matchTermsCalldata = (t) => [t.matchId, t.seasonId, ...text(t.eventName), ...text(t.title), t.opensAt, t.closesAt, t.challengeSeconds, t.outcomes.length,
    ...t.outcomes.flatMap((o) => [...limbs(o.participantId), ...text(o.label), ...limbs(o.seed)]), t.stakeToken, ...limbs(t.stakeAmount), t.ticketCap];
export const leagueCalls = (league) => ({
    registerParticipant: (p) => call(league, "register_participant", participant(p)),
    updateParticipant: (p) => call(league, "update_participant", participant(p)),
    setLeague: (leagueId, name, details) => call(league, "set_league", [leagueId, ...text(name), ...text(details)]),
    createMatch: (terms) => call(league, "create_match", matchTermsCalldata(terms)),
    openPicks: (match) => call(league, "open_picks", [match]),
    closePicks: (match) => call(league, "close_picks", [match]),
    cancelMatch: (match, revision, reason) => call(league, "cancel_match", [match, revision, short(reason)]),
    proposeOutcome: (match, revision, outcome) => call(league, "propose_result", [match, revision, 0, outcome, short("official_result")]),
    proposeVoid: (match, revision, reason) => call(league, "propose_result", [match, revision, 1, short(reason), short("official_result")]),
    finalizeResult: (match) => call(league, "finalize_result", [match]),
    openPool: (match, prizes) => call(league, "open_pool", [match, prizes.length, ...prizes.flatMap((p) => [PRIZE_KINDS.indexOf(p.kind), p.contract, ...limbs(p.value), p.count])]),
    pick: (match, outcome, stake, minLocked) => call(league, "pick", [match, outcome, ...limbs(stake), ...limbs(minLocked)]),
    claim: (match) => call(league, "claim", [match]),
    settleClaim: (match, player) => call(league, "settle_claim", [match, player]),
    withdrawSponsor: (match) => call(league, "withdraw_sponsor", [match]),
    redeemSnapshot: (pool, old) => call(league, "redeem_snapshot", [pool, old]),
});
export const tokenCalls = (token) => ({
    approve: (spender, amount) => call(token, "approve", [spender, ...limbs(amount)]),
    transfer: (to, amount) => call(token, "transfer", [to, ...limbs(amount)]),
});
export const nftCalls = (contract) => ({
    approve: (to, tokenId) => call(contract, "approve", [to, ...limbs(tokenId)]),
    transferFrom: (from, to, tokenId) => call(contract, "transfer_from", [from, to, ...limbs(tokenId)]),
});
export const gachaCalls = (gacha) => ({
    strike: (pool) => call(gacha, "strike", [pool]),
    keep: (pool) => call(gacha, "keep", [pool]),
    deliver: (pool, player) => call(gacha, "deliver", [pool, player]),
    settleAhead: (pool, ahead) => Array.from({ length: Math.min(Math.max(ahead, 1), MAX_CALLS) }, () => call(gacha, "settle", [pool])),
});
export const MAX_PRIZE_LINES = 50;
export function reveal(at, o) {
    const total = o.prizes.reduce((n, p) => n + p.count, 0);
    if (total !== o.winners)
        throw new Error(`${total} prizes for ${o.winners} winners: give exactly one each`);
    if (o.prizes.length > MAX_PRIZE_LINES)
        throw new Error(`${o.prizes.length} prize lines, at most ${MAX_PRIZE_LINES}`);
    const tokens = new Map();
    for (const p of o.prizes)
        if (p.kind === "tokens")
            tokens.set(p.contract, (tokens.get(p.contract) ?? 0n) + p.value * BigInt(p.count));
    return [...(o.register ?? []), ...[...tokens].map(([token, sum]) => tokenCalls(token).approve(at.gacha, sum)),
        ...o.prizes.filter((p) => p.kind === "nft").map((p) => nftCalls(p.contract).approve(at.gacha, p.value)), leagueCalls(at.league).openPool(o.match, o.prizes)];
}
