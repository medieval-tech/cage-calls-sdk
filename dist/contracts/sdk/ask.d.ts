import { type Call } from "./calls.ts";
import { type Sending } from "./send.ts";
import { type Contracts, type SessionFor } from "./session.ts";
export type Ask = {
    kind: "create";
    recover: boolean;
} | {
    kind: "play";
    sessionFor: SessionFor;
    sessionPub: string;
    expiresAt: number;
} | {
    kind: "call";
    call: Call;
    before: number;
    nonce: string;
} | {
    kind: "delete";
    before: number;
} | {
    kind: "move";
};
export type Signing = Exclude<Ask, {
    kind: "create";
} | {
    kind: "move";
}>;
export declare const MOVE_SECONDS = 3600;
export type Opened = {
    ask: Ask;
    challenge: string | null;
    email: string;
    wallet: string | null;
    credentialId: string | null;
};
export type Proof = {
    credentialId: string;
    authenticatorData: string;
    clientDataJSON: string;
    signature: string;
};
export declare function ownerCall(wallet: string, call: Call): "pause" | "cancel" | {
    what: Sending;
    to: string;
} | null;
export declare const signingHash: (chainId: string, contracts: Contracts, wallet: string, ask: Signing) => string;
export declare const moveHash: (chainId: string, wallet: string, digest: string) => string;
export declare const digestOf: (secret: string) => string;
