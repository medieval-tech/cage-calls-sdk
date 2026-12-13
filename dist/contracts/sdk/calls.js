import { CallData, byteArray, hash, shortString } from "starknet";
import { METADATA, limbs, relicDefinitionId } from "./definitions.js";
import { VIRTUAL_UNIT, seedAmounts } from "./league.js";
const names = new Map();
const call = (to, entrypoint, args) => {
    const selector = hash.getSelectorFromName(entrypoint);
    names.set(selector, entrypoint);
    return { to, selector, calldata: args.map((a) => `0x${BigInt(a).toString(16)}`) };
};
export const entrypointOf = (c) => names.get(c.selector) ?? (() => { throw new Error(`no builder made selector ${c.selector}`); })();
export const MAX_CALLS = 8;
const text = (s) => CallData.compile(byteArray.byteArrayFromString(s));
const short = (s) => (s ? shortString.encodeShortString(s) : 0);
const participant = (p) => [p.leagueId, ...limbs(p.participantId), ...text(p.name), ...text(p.details)];
const definition = (d) => [...limbs(relicDefinitionId(d)),
    ...Object.keys(METADATA).flatMap((k) => { const v = d[k]; return typeof v === "bigint" ? limbs(v) : [typeof v === "string" ? short(v) : v]; }),
    ...text(d.eventName), ...text(d.tokenUri), d.firstEdition, d.maxEditions];
export const ammaOutcomes = (a, b) => {
    const [seedA, seedB, draw] = seedAmounts(2n * VIRTUAL_UNIT, [1n, 1n, 0n]);
    return [{ ...a, selectable: true, seed: seedA }, { ...b, selectable: true, seed: seedB }, { participantId: 0n, label: "Draw", category: "", selectable: false, seed: draw }];
};
export const matchTermsCalldata = (t) => [t.matchId, t.leagueId, t.seasonId, ...text(t.eventName), t.sponsor, t.opensAt, t.closesAt, t.resolveAt, t.challengeSeconds, t.outcomes.length,
    ...t.outcomes.flatMap((o) => [...limbs(o.participantId), ...text(o.label), ...text(o.category), o.selectable ? 1 : 0, ...limbs(o.seed)]), t.stakeToken, ...limbs(t.stakeAmount)];
export const leagueCalls = (league) => ({
    registerParticipant: (p) => call(league, "register_participant", participant(p)),
    updateParticipant: (p) => call(league, "update_participant", participant(p)),
    createMatch: (terms) => call(league, "create_match", matchTermsCalldata(terms)),
    openPicks: (match) => call(league, "open_picks", [match]),
    closePicks: (match) => call(league, "close_picks", [match]),
    cancelMatch: (match, revision, reason) => call(league, "cancel_match", [match, revision, short(reason)]),
    proposeOutcome: (match, revision, outcome) => call(league, "propose_result", [match, revision, 0, outcome, short("official_result")]),
    proposeVoid: (match, revision, reason) => call(league, "propose_result", [match, revision, 1, short(reason), short("official_result")]),
    finalizeResult: (match) => call(league, "finalize_result", [match]),
    openPool: (match, definitions) => call(league, "open_pool", [match, definitions.length, ...definitions.flatMap(limbs)]),
    pick: (match, outcome, stake, minLocked) => call(league, "pick", [match, outcome, ...limbs(stake), ...limbs(minLocked)]),
    claim: (match) => call(league, "claim", [match]),
    settleClaim: (match, player) => call(league, "settle_claim", [match, player]),
    withdrawSponsor: (match) => call(league, "withdraw_sponsor", [match]),
    redeemSnapshot: (pool, old) => call(league, "redeem_snapshot", [pool, old]),
});
export const CALLS_DECIMALS = 18, FAUCET_AMOUNT = 1000n * 10n ** 18n;
export const tokenCalls = (token) => ({
    approve: (spender, amount) => call(token, "approve", [spender, ...limbs(amount)]),
    faucet: () => call(token, "faucet", []),
});
export const gachaCalls = (gacha) => ({
    strike: (pool) => call(gacha, "strike", [pool]),
    keep: (pool) => call(gacha, "keep", [pool]),
    settleAhead: (pool, ahead) => Array.from({ length: Math.min(Math.max(ahead, 1), MAX_CALLS) }, () => call(gacha, "settle", [pool])),
});
export const relicCalls = (relic) => ({
    registerDefinitions: (definitions) => call(relic, "register_definitions", [definitions.length, ...definitions.flatMap(definition)]),
    link: (old, destination, signature) => call(relic, "link", [old, destination, signature.length, ...signature]),
    migrateRelics: (old, tokenIds) => call(relic, "migrate_relics", [old, tokenIds.length, ...tokenIds.flatMap((t) => limbs(BigInt(t)))]),
});
