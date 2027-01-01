import type { MatchId } from "../../indexer/api.ts";
import { type ParticipantEntry } from "./league.ts";
import { type Prize } from "./replay.ts";
export type Call = {
    to: string;
    selector: string;
    calldata: string[];
};
export declare const selector: (name: string) => bigint;
export declare const call: (to: string, entrypoint: string, args: (number | bigint | string)[]) => Call;
export declare const entrypointOf: (c: Call) => string;
type Match = MatchId | bigint;
type Revision = number | bigint;
export declare const MAX_CALLS = 8;
export type Outcome = {
    participantId: bigint;
    label: string;
    seed: bigint;
};
export type MatchTerms = {
    matchId: Match;
    seasonId: bigint;
    eventName: string;
    title: string;
    opensAt: number;
    closesAt: number;
    challengeSeconds: number;
    outcomes: Outcome[];
    stakeToken: string;
    stakeAmount: bigint;
    ticketCap: number;
};
export declare const text: (s: string) => import("starknet").Calldata;
export declare const matchTermsCalldata: (t: MatchTerms) => (string | number | bigint)[];
export declare const leagueCalls: (league: string) => {
    registerParticipant: (p: ParticipantEntry) => Call;
    updateParticipant: (p: ParticipantEntry) => Call;
    setLeague: (leagueId: number, name: string, details: string) => Call;
    createMatch: (terms: MatchTerms) => Call;
    openPicks: (match: Match) => Call;
    closePicks: (match: Match) => Call;
    cancelMatch: (match: Match, revision: Revision, reason: string) => Call;
    proposeOutcome: (match: Match, revision: Revision, outcome: number) => Call;
    proposeVoid: (match: Match, revision: Revision, reason: string) => Call;
    finalizeResult: (match: Match) => Call;
    openPool: (match: Match, prizes: readonly Prize[]) => Call;
    pick: (match: Match, outcome: number, stake: bigint, minLocked: bigint) => Call;
    claim: (match: Match) => Call;
    settleClaim: (match: Match, player: string) => Call;
    withdrawSponsor: (match: Match) => Call;
    redeemSnapshot: (pool: Match, old: string) => Call;
};
export declare const tokenCalls: (token: string) => {
    approve: (spender: string, amount: bigint) => Call;
    transfer: (to: string, amount: bigint) => Call;
};
export declare const nftCalls: (contract: string) => {
    approve: (to: string, tokenId: bigint) => Call;
    transferFrom: (from: string, to: string, tokenId: bigint) => Call;
};
export declare const gachaCalls: (gacha: string) => {
    strike: (pool: Match) => Call;
    keep: (pool: Match) => Call;
    deliver: (pool: Match, player: string) => Call;
    settleAhead: (pool: Match, ahead: number) => Call[];
};
export declare const MAX_PRIZE_LINES = 50;
export declare function reveal(at: {
    league: string;
    gacha: string;
}, o: {
    match: Match;
    winners: number;
    prizes: readonly Prize[];
    register?: readonly Call[];
}): Call[];
export {};
