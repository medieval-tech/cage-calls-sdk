export declare const VIRTUAL_UNIT: bigint;
export declare const TICKET_CAP = 10n;
export declare function seedAmounts(funding: bigint, input: readonly bigint[]): bigint[];
export declare function quote(stake: bigint, numerator: bigint, denominator: bigint, unit: bigint, cap?: bigint): {
    lockedAmount: bigint;
    baseTickets: bigint;
    bonusNumerator: bigint;
    bonusDenominator: bigint;
};
export declare function ticketRoll(locked: bigint, random: bigint, unit: bigint, cap?: bigint): bigint;
export declare function rollRandom(chain: string, league: string, match: bigint, player: string, block: bigint, blockHash: string): bigint;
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
    leagueId: number;
    seasonId: bigint;
    sponsor: bigint;
    eventName: string;
    opensAt: number;
    closesAt: number;
    resolveAt: number;
    challengeSeconds: number;
    outcomes: {
        participantId: bigint;
        label: string;
        category: string;
        selectable: boolean;
        seedAmount: bigint;
    }[];
    stakeToken: string;
    stakeAmount: bigint;
    status: MatchStatus;
    createdAt: number;
    ticketCap: number;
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
    /** A Cairo ByteArray: full 31-byte words, then the pending word and its length. */
    bytes(): string;
    resolution(): Resolution;
    done(): void;
}
export declare const hex: (n: string | number | bigint) => string;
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
export declare const withoutResolver: (data: readonly string[]) => string[];
export type LeagueView = {
    leagueId: number;
    admin: string;
    collection: string;
    name: string;
};
export type AllowedToken = {
    address: string;
    symbol: string;
    decimals: number;
};
export declare const parseLeagueCreated: (event: {
    keys: readonly string[];
    data: readonly string[];
}) => LeagueView;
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
/** `ILeague.pick_of` answer. */
export declare function parsePick(felts: readonly string[]): PickView | null;
