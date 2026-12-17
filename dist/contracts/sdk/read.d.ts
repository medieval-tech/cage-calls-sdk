import { type Api } from "../../indexer/api.ts";
export type ReadPath = keyof Api;
export declare class ReadError extends Error {
    readonly status: number;
    constructor(status: number, message: string);
}
export declare const answers: (base: string, fetcher: typeof fetch) => <P extends ReadPath>(path: P, query: object) => Promise<{
    data: Api[P]["response"];
    version: number;
}>;
export declare function readClient(base: string, fetcher?: typeof fetch): <P extends ReadPath>(path: P, query: Api[P]["query"]) => Promise<Api[P]["response"]>;
export declare const ingester: (url: string, log: (line: string) => void, secret?: string, fetcher?: typeof fetch) => (txHash: string) => Promise<void>;
