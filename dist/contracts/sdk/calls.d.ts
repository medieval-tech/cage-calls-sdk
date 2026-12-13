import type { MatchId } from "../../indexer/api.ts";
import { type RelicDefinition } from "./definitions.ts";
import { type ParticipantEntry } from "./league.ts";
export type Call = {
    to: string;
    selector: string;
    calldata: string[];
};
export declare const entrypointOf: (c: Call) => string;
type Match = MatchId | bigint;
type Revision = number | bigint;
export declare const MAX_CALLS = 8;
export type Outcome = {
    participantId: bigint;
    label: string;
    category: string;
    selectable: boolean;
    seed: bigint;
};
export type MatchTerms = {
    matchId: Match;
    leagueId: number;
    seasonId: bigint;
    eventName: string;
    sponsor: bigint;
    opensAt: number;
    closesAt: number;
    resolveAt: number;
    challengeSeconds: number;
    outcomes: Outcome[];
    stakeToken: string;
    stakeAmount: bigint;
};
export declare const ammaOutcomes: (a: {
    participantId: bigint;
    label: string;
    category: string;
}, b: typeof a) => Outcome[];
export declare const matchTermsCalldata: (t: MatchTerms) => (string | number | bigint)[];
export declare const leagueCalls: (league: string) => {
    registerParticipant: (p: ParticipantEntry) => Call;
    updateParticipant: (p: ParticipantEntry) => Call;
    createMatch: (terms: MatchTerms) => Call;
    openPicks: (match: Match) => Call;
    closePicks: (match: Match) => Call;
    cancelMatch: (match: Match, revision: Revision, reason: string) => Call;
    proposeOutcome: (match: Match, revision: Revision, outcome: number) => Call;
    proposeVoid: (match: Match, revision: Revision, reason: string) => Call;
    finalizeResult: (match: Match) => Call;
    openPool: (match: Match, definitions: readonly bigint[]) => Call;
    pick: (match: Match, outcome: number, stake: bigint, minLocked: bigint) => Call;
    claim: (match: Match) => Call;
    settleClaim: (match: Match, player: string) => Call;
    withdrawSponsor: (match: Match) => Call;
    redeemSnapshot: (pool: Match, old: string) => Call;
};
export declare const CALLS_DECIMALS = 18, FAUCET_AMOUNT: bigint;
export declare const tokenCalls: (token: string) => {
    approve: (spender: string, amount: bigint) => Call;
    faucet: () => Call;
};
export declare const gachaCalls: (gacha: string) => {
    strike: (pool: Match) => Call;
    keep: (pool: Match) => Call;
    settleAhead: (pool: Match, ahead: number) => Call[];
};
export declare const relicCalls: (relic: string) => {
    registerDefinitions: (definitions: readonly RelicDefinition[]) => Call;
    link: (old: string, destination: string, signature: string[]) => Call;
    migrateRelics: (old: string, tokenIds: (string | bigint)[]) => Call;
};
export {};
