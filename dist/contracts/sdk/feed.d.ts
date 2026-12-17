import { type Api, type Change, type Ran } from "../../indexer/api.ts";
import { type ReadPath } from "./read.ts";
export type Shown<P extends ReadPath> = {
    data?: Api[P]["response"];
    error?: Error;
};
type Query = Record<string, unknown>;
export declare function applied(query: Query, data: any, { route, of, key, rows }: Change): any;
export type Feed = ReturnType<typeof readFeed>;
export declare function readFeed(base: string, fetcher: typeof fetch): {
    hold: () => () => void;
    get: <P extends ReadPath>(path: P, query: Api[P]["query"]) => Shown<P>;
    subscribe<P extends ReadPath>(path: P, query: Api[P]["query"], listener: () => void): () => void;
    reread(path?: ReadPath, query?: Query): Promise<void>;
    until: <P extends ReadPath, T>(path: P, query: Api[P]["query"], read: (data: Api[P]["response"]) => T | undefined, seconds: number) => Promise<T>;
    ran: (hash: string) => Promise<Ran | null>;
    wake(): void;
};
export {};
