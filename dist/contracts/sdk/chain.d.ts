import { RpcProvider, type RpcProviderOptions } from "starknet";
export declare const PRE_CONFIRMED: "pre_confirmed";
type Fetch = NonNullable<RpcProviderOptions["baseFetch"]>;
export declare function steadyViews(fetcher?: Fetch): Fetch;
export declare const chainReader: (nodeUrl: string, baseFetch?: Fetch) => RpcProvider;
export {};
