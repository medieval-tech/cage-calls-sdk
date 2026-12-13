import { type TypedData } from "starknet";
import type { MatchId } from "../../indexer/api.ts";
import type { Call } from "./calls.ts";
export type Bytes = Uint8Array;
export type Passkey = {
    create(o: {
        challenge: Bytes;
        rpId: string;
    }): Promise<{
        attestationObject: Bytes;
        clientDataJSON: Bytes;
    }>;
    get(o: {
        challenge: Bytes;
        rpId: string;
    }): Promise<{
        credentialId: Bytes;
        authenticatorData: Bytes;
        clientDataJSON: Bytes;
        signature: Bytes;
    }>;
};
export type KeyValue = {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
};
export type Chain = {
    callContract(call: {
        contractAddress: string;
        entrypoint: string;
        calldata: string[];
    }): Promise<string[]>;
    waitForTransaction(txHash: string): Promise<any>;
    getBlock(block: number): Promise<any>;
    getBlockNumber(): Promise<number>;
};
export type AccountConfig = {
    service: string;
    readApi: string;
    origin: string;
    rpId: string;
    gacha: string;
    calls: string;
    chain: Chain;
    passkey: Passkey;
    storage: KeyValue;
    fetch?: typeof fetch;
};
export declare const ESCAPE_STATUSES: readonly ["none", "waiting", "ready", "expired"];
export type Escape = {
    status: (typeof ESCAPE_STATUSES)[number];
    readyAt: number | null;
};
export type Me = {
    address: string;
    publicKeyX: string;
    deployed: boolean;
    recovery: Escape;
    canRecover: boolean;
};
export type Session = {
    priv: string;
    pub: string;
    expiresAt: number;
    sessionHash: string;
    cacheOwnerGuid: string;
    ownerSessionSignature: string[];
};
export type Pending = {
    name: string;
    nonce: string;
    before: number;
    body: unknown;
    match: MatchId;
    baseline: string;
};
export type Saved = {
    session?: Session;
    pending?: Pending;
};
export type AccountErrorCode = "storage" | "expired" | "unsent" | "reverted" | "timeout" | "outdated";
export declare function until<T>(what: string, read: () => Promise<T>, ok: (v: T) => boolean, secs?: number): Promise<T>;
export declare const live: (s?: Session) => boolean;
export declare function accountClient(c: AccountConfig): {
    read: <P extends import("./read.ts").ReadPath>(path: P, query: import("../../indexer/api.ts").Api[P]["query"]) => Promise<import("../../indexer/api.ts").Api[P]["response"]>;
    store: (me: Me) => Promise<{
        get: () => Saved;
        keep(patch: Partial<Saved>): Promise<void>;
    }>;
    act: (me: Me, s: {
        get: () => Saved;
        keep(patch: Partial<Saved>): Promise<void>;
    }, name: "claim" | "strike" | "keep" | "pick" | "faucet" | "settle" | "link" | "settleClaim" | "migrate", match: MatchId, calls: Call[], say: (status: string, event?: {
        action: "claim" | "strike" | "keep" | "pick" | "faucet" | "settle" | "link" | "settleClaim" | "migrate";
        stage: "sending" | "confirming" | "done";
        again?: "claim" | "strike" | "keep" | "pick" | "faucet" | "settle" | "link" | "settleClaim" | "migrate";
    }) => void) => Promise<boolean>;
    poolView: (match: MatchId, player: string) => Promise<{
        tickets: number;
        escrow: import("./replay.ts").Entry | null;
        kept: import("./replay.ts").Entry | null;
        count: number;
        last: bigint;
        cursor: bigint;
        settled: bigint;
        ahead: number;
        mintsAt: number;
        head: number;
    }>;
    myPick: (match: MatchId, player: string) => Promise<import("../../indexer/api.ts").PickRow>;
    callsBalance: (player: string) => Promise<bigint>;
    nextFaucetAt: (player: string) => Promise<number>;
    sendCode: (email: string) => Promise<any>;
    signInWithCode: (email: string, otp: string) => Promise<any>;
    signOut: () => Promise<any>;
    signInWithController(chainId: string, controller: {
        address: string;
        signMessage(t: TypedData): Promise<string[]>;
    }): Promise<void>;
    providers: () => Promise<string[]>;
    socialSignInUrl: (provider: string, back: string) => Promise<string>;
    wallet(): Promise<{
        signedIn: boolean;
        me: Me | null;
    }>;
    createPasskey: () => Promise<any>;
    openSession(me: Me, s: {
        get: () => Saved;
        keep(patch: Partial<Saved>): Promise<void>;
    }): Promise<void>;
    revokeSession(me: Me, s: {
        get: () => Saved;
        keep(patch: Partial<Saved>): Promise<void>;
    }): Promise<void>;
    beginRecovery(): Promise<void>;
    cancelRecovery: (me: Me) => Promise<void>;
    finishRecovery(): Promise<boolean>;
};
export type Account = ReturnType<typeof accountClient>;
export type AccountStore = Awaited<ReturnType<Account["store"]>>;
export type ActionName = Parameters<Account["act"]>[2];
export type ActionEvent = NonNullable<Parameters<Parameters<Account["act"]>[5]>[1]>;
