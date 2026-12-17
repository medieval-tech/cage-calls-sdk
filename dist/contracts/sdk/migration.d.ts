import { type TypedData } from "starknet";
import { type Call } from "./calls.ts";
import type { PRE_CONFIRMED } from "./chain.ts";
export declare const MOVE_READS: readonly ["escrowed_token", "get_owned_relics", "legacy_gacha", "linked", "max_migration_batch_size", "owner_of", "snapshot_credit", "snapshot_redeemed"];
export type MoveRead = (typeof MOVE_READS)[number];
export declare const moveMethods: (d: {
    relic: string;
}) => [string, string][];
export declare const moveCalls: (relic: string) => {
    link: (old: string, destination: string, signature: string[]) => Call;
    migrateRelics: (old: string, tokenIds: (string | bigint)[]) => Call;
};
export declare const consentText = "Permanently send all current and future relics owned by this account to the destination below. This link cannot be changed.";
export declare const linkTypedData: ({ chainId, relic }: {
    chainId: string;
    relic: string;
}, old: string, destination: string) => TypedData;
export declare const signInTypedData: (chainId: string, site: string, controller: string, challenge: string) => TypedData;
export declare const controllerMessages: (chainId: string) => {
    types: Record<string, import("starknet").StarknetType[]>;
    primaryType: string;
    domain: import("starknet").StarknetDomain;
}[];
type Event = {
    keys: string[];
    transaction_hash?: string;
};
export type MigrationChain = {
    callContract(call: {
        contractAddress: string;
        entrypoint: MoveRead;
        calldata: string[];
    }): Promise<string[]>;
    getEvents(filter: {
        address: string;
        keys: string[][];
        from_block: {
            block_number: number;
        };
        to_block: "latest" | typeof PRE_CONFIRMED | {
            block_hash: string;
        };
        chunk_size: number;
        continuation_token?: string;
    }): Promise<{
        events: Event[];
        continuation_token?: string;
    }>;
};
export declare function moverCalls(relic: string, old: string, held: string[], escrowed: string[], batch?: number): Call[];
export declare function eventKeys(chain: Pick<MigrationChain, "getEvents">, address: string, keys: string[][], from: number | undefined, to?: "latest" | {
    block_hash: string;
}): Promise<string[][]>;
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
