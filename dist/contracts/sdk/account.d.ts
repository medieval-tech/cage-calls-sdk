import { type TypedData } from "starknet";
import type { MatchId } from "../../indexer/api.ts";
import { type Opened } from "./ask.ts";
import { type Call } from "./calls.ts";
import type { Deployment } from "./deployments.ts";
import { type MigrationChain, type MoveRead } from "./migration.ts";
import { PRE_CONFIRMED, type ChainRead } from "./chain.ts";
import { type Sending } from "./send.ts";
import { type Contracts, type SessionFor } from "./session.ts";
type Bytes = Uint8Array;
export type Passkey = {
    create(o: {
        challenge: Bytes;
        rpId: string;
        user: {
            id: Bytes;
            name: string;
        };
    }): Promise<{
        attestationObject: Bytes;
        clientDataJSON: Bytes;
    }>;
    get(o: {
        challenge: Bytes;
        rpId: string;
        credentialId?: Bytes;
    }): Promise<{
        credentialId: Bytes;
        authenticatorData: Bytes;
        clientDataJSON: Bytes;
        signature: Bytes;
    }>;
};
export type Open = (url: string) => Promise<string | null>;
export type KeyValue = {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    remove(key: string): Promise<void>;
    keys(prefix: string): Promise<string[]>;
};
export type Chain = Pick<MigrationChain, "getEvents"> & {
    callContract(call: {
        contractAddress: string;
        entrypoint: ChainRead | MoveRead;
        calldata: string[];
    }, block?: number | typeof PRE_CONFIRMED): Promise<string[]>;
    getTransactionReceipt(txHash: string): Promise<any>;
    getBlock(block: number): Promise<any>;
    getBlockNumber(): Promise<number>;
};
export type AccountConfig = {
    deployment: Contracts & Pick<Deployment, "chainId" | "guardian" | "guardianFromBlock">;
    service: string;
    readApi: string;
    origin: string;
    rpId: string;
    chain: Chain;
    storage: KeyValue;
    fetch?: typeof fetch;
    back?: string;
    sessionFor?: SessionFor;
} & ({
    passkey: Passkey;
    open?: Open;
} | {
    passkey: "tab";
    open: Open;
});
export declare const ESCAPE_STATUSES: readonly ["none", "waiting", "ready", "expired"];
export type Escape = {
    status: (typeof ESCAPE_STATUSES)[number];
    readyAt: number | null;
};
export declare const escapeOf: (felts: string[] | null) => Escape;
export type Controller = {
    address: string;
    signMessage(t: TypedData): Promise<string[]>;
};
export type Me = {
    address: string;
    credentialId: string;
    publicKeyX: string;
    deployKeyX: string;
    salt: string;
    deployed: boolean;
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
export declare const claimsKey: (address: string) => string;
export declare const playSigned: ({ priv, pub: sessionPub, sessionHash, expiresAt, cacheOwnerGuid, ownerSessionSignature }: Session, sessionFor: SessionFor, execution: string) => {
    sessionFor: "player" | "operator";
    expiresAt: number;
    sessionPub: string;
    cacheOwnerGuid: string;
    ownerSessionSignature: string[];
    sig: {
        r: string;
        s: string;
    };
};
export type Pending = {
    name: string;
    nonce: string;
    before: number;
    body: unknown;
    match: MatchId;
};
export type UnconfirmedSend = {
    call: Call;
    hash: string;
    from: number;
    nonce: string;
    before: number;
    body?: unknown;
};
type Saved = {
    session?: Session;
    pending?: Pending;
    owner?: string;
};
export type AccountErrorCode = "storage" | "expired" | "unsent" | "reverted" | "odds_moved" | "timeout" | "outdated" | "swapped" | "not_address" | "not_wallet" | "own_wallet" | "unused_address" | "cut_address" | "not_held" | "wrong_wallet" | "other_passkey" | "recovering" | "not_back" | "not_allowed";
export declare function until<T>(what: string, read: () => Promise<T>, ok: (v: T) => boolean, secs?: number, rest?: (_v: T) => number): Promise<T>;
export declare const untilBlock: (chain: Pick<Chain, "getBlockNumber">, block: number) => Promise<number>;
export declare const live: (s?: Session) => boolean;
export declare function accountClient(c: AccountConfig): {
    read: <P extends import("./read.ts").ReadPath>(path: P, query: import("../../indexer/api.ts").Api[P]["query"]) => Promise<import("../../indexer/api.ts").Api[P]["response"]>;
    feed: {
        hold: () => () => void;
        get: <P extends import("./read.ts").ReadPath>(path: P, query: import("../../indexer/api.ts").Api[P]["query"]) => import("./feed.ts").Shown<P>;
        subscribe<P extends import("./read.ts").ReadPath>(path: P, query: import("../../indexer/api.ts").Api[P]["query"], listener: () => void): () => void;
        reread(path?: import("./read.ts").ReadPath, query?: {
            [x: string]: unknown;
        }): Promise<void>;
        until: <P extends import("./read.ts").ReadPath, T>(path: P, query: import("../../indexer/api.ts").Api[P]["query"], read: (data: import("../../indexer/api.ts").Api[P]["response"]) => T | undefined, seconds: number) => Promise<T>;
        ran: (hash: string) => Promise<import("../../indexer/api.ts").Ran | null>;
        wake(): void;
    };
    store: (me: Me) => Promise<{
        mine: () => boolean;
        refresh: () => Promise<void>;
        get: () => Saved;
        keep: (patch: Partial<Saved>) => Promise<void>;
        clearPending: (nonce: string) => Promise<void>;
    }>;
    act: (me: Me, s: {
        mine: () => boolean;
        refresh: () => Promise<void>;
        get: () => Saved;
        keep: (patch: Partial<Saved>) => Promise<void>;
        clearPending: (nonce: string) => Promise<void>;
    }, name: "strike" | "keep" | "link" | "faucet" | "pick" | "migrate" | "operate", match: MatchId, calls: Call[], say: (status: string, event?: {
        action: "strike" | "keep" | "link" | "faucet" | "pick" | "migrate" | "operate";
        stage: "sending" | "confirming" | "done";
        again?: "strike" | "keep" | "link" | "faucet" | "pick" | "migrate" | "operate";
        txHash?: string;
    }) => void) => Promise<boolean>;
    claim: (me: Me, s: {
        mine: () => boolean;
        refresh: () => Promise<void>;
        get: () => Saved;
        keep: (patch: Partial<Saved>) => Promise<void>;
        clearPending: (nonce: string) => Promise<void>;
    }, matches: MatchId[]) => Promise<void>;
    bring: (me: Me, s: {
        mine: () => boolean;
        refresh: () => Promise<void>;
        get: () => Saved;
        keep: (patch: Partial<Saved>) => Promise<void>;
        clearPending: (nonce: string) => Promise<void>;
    }, match: MatchId, say: (state: "drawing" | "arriving") => void) => Promise<void>;
    nextFaucetAt: (player: string) => Promise<number>;
    sendCode: (email: string, league?: number | null) => Promise<any>;
    signInWithCode: (email: string, otp: string) => Promise<any>;
    signOut: (everywhere?: boolean) => Promise<any>;
    deleteAccount(me: Me | null): Promise<string | null>;
    signInWithController(controller: Controller): Promise<void>;
    providers: () => Promise<string[]>;
    proof: () => Promise<string>;
    socialSignInUrl: (provider: string, back: string) => Promise<string>;
    wallet: () => Promise<{
        signedIn: boolean;
        me: Me | null;
    }>;
    createPasskey: () => Promise<any>;
    openSession(me: Me, s: {
        mine: () => boolean;
        refresh: () => Promise<void>;
        get: () => Saved;
        keep: (patch: Partial<Saved>) => Promise<void>;
        clearPending: (nonce: string) => Promise<void>;
    }): Promise<void>;
    signLink(me: Me, s: {
        mine: () => boolean;
        refresh: () => Promise<void>;
        get: () => Saved;
        keep: (patch: Partial<Saved>) => Promise<void>;
        clearPending: (nonce: string) => Promise<void>;
    }, controller: Controller): Promise<string[]>;
    revokeSession(me: Me, s: {
        mine: () => boolean;
        refresh: () => Promise<void>;
        get: () => Saved;
        keep: (patch: Partial<Saved>) => Promise<void>;
        clearPending: (nonce: string) => Promise<void>;
    }): Promise<void>;
    checkAddress: (me: Me, text: string) => Promise<{
        address: string;
        used: boolean;
    }>;
    openSends: (me: Me) => Promise<UnconfirmedSend[]>;
    send: (me: Me, what: Sending, to: string, anyway?: boolean) => Promise<void>;
    checkSend: (me: Me, p: UnconfirmedSend) => Promise<void>;
    openAsk(code: string, signs: string | null): Promise<Opened>;
    move: () => Promise<void>;
    signInToMove(code: string, o: Opened): Promise<string>;
    answerAsk(code: string, o: Opened): Promise<string>;
    beginRecovery(): Promise<void>;
    recovery: (address: string) => Promise<Escape>;
    cancelRecovery(address: string, readyAt: number): Promise<void>;
    finishRecovery(): Promise<void>;
};
export type Account = ReturnType<typeof accountClient>;
export type AccountStore = Awaited<ReturnType<Account["store"]>>;
export type ActionName = Parameters<Account["act"]>[2];
export type ActionEvent = NonNullable<Parameters<Parameters<Account["act"]>[5]>[1]>;
export {};
