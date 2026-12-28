import type { AllowedToken, LeagueView, MatchSummary, ParticipantEntry, PickView } from "../contracts/sdk/league.ts";
import type { Prize, RawEvent } from "../contracts/sdk/replay.ts";
import type * as Sdk from "../contracts/sdk/index.ts";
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
        listed: boolean;
    }[];
};
export type Match = {
    matchId: MatchId;
    leagueId: number;
} & Wire<MatchSummary>;
type PickClaim = Wire<PickView>["claim"];
export type PickRow = {
    matchId: MatchId;
    player: Address;
    at: number;
    txHash: string;
} & Omit<Wire<PickView>, "claim"> & {
    claim: Exclude<PickClaim, {
        kind: "rollPending";
    }> | (Extract<PickClaim, {
        kind: "rollPending";
    }> & {
        entropyHash: string | null;
    });
};
export type PrizeLine = Wire<Prize> & {
    left: number;
    tokenUri: string | null;
};
export type PoolSummary = {
    matchId: MatchId;
    winners: number;
    remaining: number;
    opened: boolean;
    prizes: PrizeLine[];
    queued: string;
    settled: string;
};
export type ChainEvent = RawEvent & {
    block_number: number;
    transaction_index: number;
    block_hash: string | null;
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
export type Balance = {
    token: Address;
    balance: U256 | null;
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
        seasonId: U256;
        eventName: string;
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
    "/v1/balances": {
        query: {
            player: Address;
        };
        response: Balance[];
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
};
export declare const INGEST_PATH = "/v1/ingest", STREAM_PATH = "/v1/stream", PUSH_PATH = "/v1/push";
export declare const READ_CACHE_SECONDS = 1, VERSION_HEADER = "x-version", PING = "ping";
export type Change = {
    route: keyof Api;
    of: Record<string, string | number>;
    key: Record<string, string>;
    rows: unknown[];
};
export type Ran = {
    hash: string;
    failed: string | null;
};
export type Pushed = {
    version: number;
    after: number;
    changes: Change[];
    txs: Ran[];
};
export type Ingested = {
    events: number;
};
export declare const ingestRequest: (readApi: string, acceptedTx: string, secret?: string) => [string, {
    method: "POST";
    headers?: Record<string, string>;
}];
type Row<R extends keyof Api> = Api[R]["response"] extends (infer One)[] ? One : Api[R]["response"];
type Reads<Has extends Want, Want, TypedNotRead extends string = never> = [Has, Want, TypedNotRead];
export type Outside = {
    ammaApp: {
        sdk: Pick<typeof Sdk, "accountClient" | "chainReader" | "migrationCalls" | "SEPOLIA" | "live" | "faucet" | "FAUCET_AMOUNT" | "CALLS_DECIMALS" | "gachaCalls" | "leagueCalls" | "tokenCalls" | "quote" | "ticketsFor" | "poolView" | "readClient" | "matchId" | "SETTLE_BLOCKS">;
        types: [Sdk.Chain, Sdk.Open, Sdk.Passkey, Sdk.AccountStore, Sdk.Me, Sdk.Session, Sdk.ActionName, Sdk.ActionEvent, Sdk.Call, Sdk.MatchId, Sdk.Match, Sdk.PickRow, Sdk.PoolSummary, Sdk.Tickets, Sdk.Nft, Sdk.Migration];
        account: Pick<Sdk.Account, "act" | "bring" | "wallet" | "store" | "nextFaucetAt" | "recovery" | "cancelRecovery" | "createPasskey" | "move" | "openSession" | "revokeSession" | "sendCode" | "signInWithCode" | "signOut">;
        routes: Pick<Api, "/v1/matches" | "/v1/picks" | "/v1/pools" | "/v1/tickets" | "/v1/nfts" | "/v1/pool-events" | "/v1/balances" | "/v1/migration">;
    };
    adminPortal: {
        mirrors: {
            seedAmounts: typeof Sdk.seedAmounts;
            relicDefinitionId: typeof Sdk.relicDefinitionId;
            poolEditionCount: typeof Sdk.ammaMix;
        };
        leagues: Reads<Row<"/v1/leagues">, {
            leagueId: number;
            admin: string;
            name: string;
            details: string;
            operators: string[];
            prizeContracts: {
                contract: string;
                allowed: boolean;
            }[];
        }>;
        participants: Reads<Row<"/v1/participants">, {
            leagueId: number;
            participantId: `${bigint}` | string;
            name: string;
            details: string;
        }>;
        tokens: Reads<Row<"/v1/tokens">, {
            address: string;
            kind?: "token" | "nft";
            name?: string | null;
            symbol: string | null;
            decimals: number | null;
            allowed?: boolean;
        }>;
        matches: Reads<Row<"/v1/matches">, {
            matchId: MatchId;
            eventName: string;
            outcomes: {
                label: string;
            }[];
        }>;
        picks: Reads<Row<"/v1/picks">, {
            at: number;
            outcomeIndex: number;
            stakeAmount: string;
        }>;
        analytics: Reads<Row<"/v1/analytics">, {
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
                seasonId: string;
                eventName: string;
                newPlayers: number;
                returningPlayers: number;
                allMatchesPlayers: number;
                matches: (Reach & {
                    matchId: MatchId;
                })[];
            })[];
            relicsMinted?: Partial<Record<number, number>>;
        }>;
        ingest: Reads<Ingested, {
            events: number;
        }>;
    };
    backend: {
        mirrors: {
            baseTickets: typeof Sdk.ticketsFor;
        };
        matches: Reads<Row<"/v1/matches">, {
            matchId: string;
            eventName: string;
            outcomes: {
                participantId: string;
            }[];
            stakeAmount: string;
            ticketCap: number;
            status: {
                kind: "draft" | "open" | "closed";
            } | {
                kind: "pending";
            } | {
                kind: "finalized";
                result: {
                    kind: "outcome";
                    index: number;
                } | {
                    kind: "void";
                };
            };
        }, "leagueId" | "reason">;
        picks: Reads<Row<"/v1/picks">, {
            player: string;
            at: number;
            outcomeIndex: number;
            stakeAmount: string;
            lockedAmount: string;
        }, "matchId">;
        migration: Reads<Api["/v1/migration"]["response"], {
            old: string;
            new: string | null;
        } | null, "relicsOnOld" | "relicsEscrowed" | "relicsMoved" | "ticketsCredited" | "ticketsRedeemed" | "matchId" | "amount">;
    };
};
export {};
