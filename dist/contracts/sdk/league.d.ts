import type { PickRow } from "../../indexer/api.ts";
export declare const hex: (n: string | number | bigint) => string;
export declare const limbs: (value: bigint) => bigint[];
export declare const pair: (n: string | number | bigint) => string[];
export declare const bytesOf: (h: string) => Uint8Array<ArrayBuffer>;
export declare const u256: (felts: string[], i?: number) => bigint;
export declare const LEAGUE_SPAN: bigint;
export declare const matchIdOf: (league: number, number: number) => `${bigint}`;
export declare const VIRTUAL_UNIT: bigint;
export declare const ODDS_MOVED = "odds moved";
export declare function seedAmounts(funding: bigint, weights: readonly bigint[]): bigint[];
export declare const quote: (stake: bigint, numerator: bigint, denominator: bigint) => bigint;
export declare const sideFull: (stake: bigint, numerator: bigint, denominator: bigint, liability: bigint) => boolean;
type TicketTerms = {
    stakeAmount: bigint | string;
    ticketCap: number;
};
export declare function ticketsFor(locked: bigint, terms: TicketTerms): {
    base: bigint;
    bonus: bigint;
    unit: bigint;
};
export declare function ticketRoll(locked: bigint, random: bigint, terms: TicketTerms): bigint;
export declare const rollRandom: (chain: string, league: string, match: bigint, player: string, block: bigint, blockHash: string) => bigint;
export declare const ticketsKnown: (d: {
    chainId: string;
    league: string;
}, { claim: c, matchId, player, lockedAmount }: PickRow, terms: TicketTerms) => bigint | undefined;
export type Resolution = {
    kind: "outcome";
    index: number;
} | {
    kind: "void";
    reason: bigint;
};
export type MatchStatus = {
    kind: "draft" | "open" | "closed";
} | {
    kind: "pending";
    revision: bigint;
    result: Resolution;
    maturesAt: number;
} | {
    kind: "finalized";
    result: Resolution;
    revision: bigint;
    winnerCount: number;
    finalizedAt: number;
};
export type MatchSummary = {
    seasonId: bigint;
    eventName: string;
    title: string;
    opensAt: number;
    closesAt: number;
    challengeSeconds: number;
    outcomes: {
        participantId: bigint;
        label: string;
        seedAmount: bigint;
    }[];
    stakeToken: string;
    stakeAmount: bigint;
    ticketCap: number;
    status: MatchStatus;
    createdAt: number;
    outcomeCounts: number[];
    numerators: bigint[];
    denominator: bigint;
    liabilities: bigint[];
    funder: string;
    sponsorWithdrawn: boolean;
};
export declare class Felts {
    private f;
    private i;
    constructor(f: readonly string[], i?: number);
    next(): bigint;
    u256(): bigint;
    int(): number;
    bool(): boolean;
    list<T>(read: () => T): T[];
    bytes(): string;
    resolution(): Resolution;
    done(): void;
}
export declare function parseMatch(felts: readonly string[]): MatchSummary | null;
export type ParticipantView = {
    name: string;
    details: string;
};
export declare function parseParticipant(felts: readonly string[]): ParticipantView | null;
export type ParticipantEntry = ParticipantView & {
    leagueId: number;
    participantId: bigint;
};
export declare const parseParticipantSet: (event: {
    keys: readonly string[];
    data: readonly string[];
}) => ParticipantEntry;
export type LeagueView = {
    leagueId: number;
    admin: string;
    name: string;
    details: string;
};
export type AllowedToken = {
    address: string;
    symbol: string | null;
    decimals: number | null;
    allowed: boolean;
};
export type ClaimResult = {
    kind: "won";
    amount: bigint;
    tickets: number;
} | {
    kind: "refunded";
    amount: bigint;
} | {
    kind: "lost";
};
export type PickView = {
    outcomeIndex: number;
    stakeAmount: bigint;
    lockedAmount: bigint;
    claim: {
        kind: "unclaimed";
    } | {
        kind: "rollPending";
        entropyBlock: number;
    } | {
        kind: "settled";
        result: ClaimResult;
    };
};
export declare function parsePick(felts: readonly string[]): PickView | null;
export {};
