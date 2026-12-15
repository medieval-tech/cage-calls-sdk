import type { AllowedToken, LeagueView, MatchSummary, ParticipantEntry, PickView } from "../contracts/sdk/league.ts";
import type { Prize, RawEvent } from "../contracts/sdk/replay.ts";
export type Wire<T> = T extends bigint ? string : T extends object ? {
    [K in keyof T]: Wire<T[K]>;
} : T;
export type Address = string;
export type U256 = string;
export type MatchId = `${bigint}`;
export declare const matchId: (id: string | bigint) => MatchId;
export type League = LeagueView & {
    operators: Address[];
    prizeContracts: {
        contract: Address;
        allowed: boolean;
    }[];
};
export type Match = {
    matchId: MatchId;
    leagueId: number;
} & Wire<MatchSummary>;
export type PickRow = {
    matchId: MatchId;
    player: Address;
    at: number;
    txHash: string;
} & Wire<PickView>;
export type PrizeLine = Wire<Prize> & {
    remaining: number;
    tokenUri: string | null;
};
export type PoolSummary = {
    matchId: MatchId;
    winners: number;
    opened: boolean;
    prizes: PrizeLine[];
    queued: string;
    settled: string;
};
export type ChainEvent = RawEvent & {
    block_number: number;
    block_hash: string;
    transaction_hash: string;
};
export type Tickets = {
    matchId: MatchId;
    tickets: number;
    escrow: {
        entry: number;
        line: number;
    } | null;
    kept: {
        entry: number;
        line: number;
        delivered: boolean;
        tokenId: U256 | null;
    } | null;
    waiting: {
        id: string;
        block: number;
        ahead: number;
    } | null;
};
export type Nft = {
    contract: Address;
    tokenId: U256;
    owner: Address;
    tokenUri: string | null;
};
export type Relic = {
    tokenId: U256;
    owner: Address;
    definitionId: U256;
    editionNumber: U256;
    fightId: U256;
    rarity: number;
    eventName: string;
    tokenUri: string;
};
export type Migration = {
    old: Address;
    new: Address | null;
    relicsOnOld: U256[];
    relicsEscrowed: U256[];
    relicsMoved: U256[];
    ticketsCredited: {
        matchId: MatchId;
        amount: number;
    }[];
    ticketsRedeemed: {
        matchId: MatchId;
        amount: number;
    }[];
};
export type Status = {
    league: number;
    gacha: number;
    relic: number;
    legacyGacha?: number;
    failing?: "rpc" | "database";
};
export type HistoryFight = {
    fightId: MatchId;
    eventName: string;
    labels: string[];
    createdAt: number;
    winner: number | null;
    voided: boolean;
};
export type HistoryPick = {
    id: string;
    fightId: MatchId;
    player: Address;
    outcome: number;
    amount: U256;
    at: number;
};
type Reach = {
    predictions: number;
    players: number;
};
export type Analytics = {
    overview: Reach & {
        predictionsPerPlayer: number;
        repeatPlayers: number;
        correct: number;
        wrong: number;
        voided: number;
        unresolved: number;
    };
    daily: (Reach & {
        day: string;
        newPlayers: number;
        cumulativePlayers: number;
    })[];
    events: (Reach & {
        leagueId: number;
        seasonId: U256 | null;
        eventName: string;
        history: boolean;
        newPlayers: number;
        returningPlayers: number;
        allMatchesPlayers: number;
        matches: (Reach & {
            matchId: MatchId;
        })[];
    })[];
    relicsMinted: Record<string, number>;
};
export type Api = {
    "/v1/leagues": {
        query: {};
        response: League[];
    };
    "/v1/participants": {
        query: {
            league: number;
        };
        response: Wire<ParticipantEntry>[];
    };
    "/v1/tokens": {
        query: {};
        response: (AllowedToken & {
            kind: "token" | "nft";
            name: string | null;
        })[];
    };
    "/v1/matches": {
        query: {
            league?: number;
        };
        response: Match[];
    };
    "/v1/picks": {
        query: {
            match?: MatchId;
            player?: Address;
        };
        response: PickRow[];
    };
    "/v1/pools": {
        query: {};
        response: PoolSummary[];
    };
    "/v1/pool-events": {
        query: {
            match: MatchId;
        };
        response: ChainEvent[];
    };
    "/v1/tickets": {
        query: {
            player: Address;
        };
        response: Tickets[];
    };
    "/v1/relics": {
        query: {
            owner: Address;
            after?: U256;
            limit?: number;
        } | {
            ids: U256[];
        };
        response: {
            items: Relic[];
            next: U256 | null;
        };
    };
    "/v1/nfts": {
        query: {
            owner: Address;
            after?: string;
            limit?: number;
        };
        response: {
            items: Nft[];
            next: string | null;
        };
    };
    "/v1/migration": {
        query: {
            old: Address;
        } | {
            new: Address;
        };
        response: Migration | null;
    };
    "/v1/status": {
        query: {};
        response: Status;
    };
    "/v1/analytics": {
        query: {
            since?: number;
            league?: number;
        };
        response: Analytics;
    };
    "/v1/history-fights": {
        query: {};
        response: HistoryFight[];
    };
    "/v1/history-picks": {
        query: {
            player: Address;
        };
        response: HistoryPick[];
    };
};
export declare const INGEST_PATH = "/v1/ingest";
export type Ingested = {
    events: number;
};
export declare const ingestRequest: (readApi: string, acceptedTx: string) => [string, {
    method: "POST";
}];
export {};
