import { type Call } from "./calls.ts";
export type Sending = {
    token: string;
    amount: bigint;
} | {
    collection: string;
    tokenId: bigint;
};
export declare const sendCall: (what: Sending, from: string, to: string) => Call;
export declare const sendingOf: ({ to, calldata }: Call) => {
    what: Sending;
    to: string;
};
export declare function recipientOf(wallet: string, c: Call): bigint | null;
export declare const fullAddress: (address: string) => string;
export declare const shortAddress: (address: string) => string;
export declare function parseAddress(text: string): {
    address: string;
    whole: boolean;
} | null;
