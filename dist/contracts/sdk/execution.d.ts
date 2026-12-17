import type { Call } from "./calls.ts";
export type Execution = {
    caller: string;
    nonce: string;
    executeAfter: string;
    executeBefore: string;
    calls: Call[];
};
export declare const OWNER_SECONDS = 300, PLAY_SECONDS = 120;
export declare const executionMessage: (chainId: string, e: Execution) => {
    types: {
        StarknetDomain: {
            name: string;
            type: string;
        }[];
        OutsideExecution: {
            name: string;
            type: string;
        }[];
        Call: {
            name: string;
            type: string;
        }[];
    };
    primaryType: string;
    domain: {
        name: string;
        version: string;
        chainId: string;
        revision: string;
    };
    message: {
        Caller: string;
        Nonce: string;
        "Execute After": string;
        "Execute Before": string;
        Calls: {
            To: string;
            Selector: string;
            Calldata: string[];
        }[];
    };
};
export declare const executionHash: (chainId: string, account: string, e: Execution) => string;
export declare function executionOf(t: any, chainId: string): Execution;
export declare const sameCalls: (...sides: [Call[], Call[]]) => boolean;
export declare const outsideExecution: (calls: Call[], before: number, nonce?: string) => Execution;
export declare const ownerExecution: (call: Call, before: number, nonce?: string) => Execution;
export declare const walletCall: (wallet: string, entrypoint: "cancel_escape" | "revoke_session", calldata?: string[]) => Call;
