import { type Call as Read, type TypedData } from "starknet";
import { type Call } from "./calls.ts";
export declare const consentText = "Permanently send all current and future relics owned by this account to the destination below. This link cannot be changed.";
export declare const linkTypedData: (chainId: string, relic: string, old: string, destination: string) => TypedData;
export declare const signInTypedData: (chainId: string, site: string, controller: string, challenge: string) => TypedData;
export declare const controllerMessages: (chainId: string) => {
    types: Record<string, import("starknet").StarknetType[]>;
    primaryType: string;
    domain: import("starknet").StarknetDomain;
}[];
type Event = {
    keys: string[];
};
export type MigrationChain = {
    callContract(call: Read): Promise<string[]>;
    getEvents(filter: {
        address: string;
        keys: string[][];
        from_block: {
            block_number: number;
        };
        to_block: "latest";
        chunk_size: number;
        continuation_token?: string;
    }): Promise<{
        events: Event[];
        continuation_token?: string;
    }>;
};
export declare function moverCalls(relic: string, old: string, held: string[], escrowed: string[], batch?: number): Call[];
export type MigrationDeployment = {
    league: string;
    relic: string;
    fromBlock: number;
    legacyGachaFromBlock?: number;
};
export declare function migrationCalls(chain: MigrationChain, deployment: MigrationDeployment, old: string, destination: string, signature: string[]): Promise<Call[][]>;
export declare function waiting(chain: MigrationChain, league: string, batches: Call[][]): Promise<{
    relics: number;
    tickets: number;
}>;
export declare function buttonBatches(p: {
    relic: string;
    league: string;
    old: string;
    destination: string;
    signature: string[];
    linked: boolean;
    redeem: bigint[];
    held: string[];
    escrowed: string[];
    batch: number;
}): Call[][];
export {};
