import type { Call } from "./calls.ts";
import type { Deployment } from "./deployments.ts";
import { moveMethods } from "./migration.ts";
import { type PasskeyOwner } from "./passkey.ts";
export type Contracts = Pick<Deployment, "league" | "gacha" | "calls" | "tokens"> & Parameters<typeof moveMethods>[0];
export declare const SESSION_SECONDS: number;
declare const METHODS: {
    player: (d: Contracts) => [string, string][];
    operator: (d: Contracts) => [string, string][];
};
export type SessionFor = keyof typeof METHODS;
export declare const SESSION_KINDS: SessionFor[];
export declare function methodTree(contracts: Contracts, sessionFor: SessionFor): {
    methods: (readonly [bigint, bigint])[];
    leaves: bigint[];
    root: bigint;
};
export declare const inSession: (contracts: Contracts, sessionFor: SessionFor, c: Call) => boolean;
export declare function sessionOf(chainId: string, account: string, contracts: Contracts, sessionFor: SessionFor, expiresAt: number, sessionPub: string): {
    session: {
        expiresAt: bigint;
        allowedMethodsRoot: bigint;
        metadataHash: bigint;
        sessionKeyGuid: bigint;
    };
    hash: string;
    proofFor: (c: Call) => bigint[];
};
export type PlaySession = ReturnType<typeof sessionOf>["session"];
export declare const sessionMessage: (execHash: string, sessionHash: string, cacheOwnerGuid: bigint) => string;
export declare const keyGuid: (publicKey: string) => bigint;
export declare const webauthnGuid: (felts: (string | bigint)[]) => bigint;
export declare const passkeyGuid: (o: PasskeyOwner) => bigint;
export {};
