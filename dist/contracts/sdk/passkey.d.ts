import { hex as toHex } from "./league.ts";
export declare const READY_CLASS_HASH = "0x73414441639dcd11d1846f287650a00c60c416b9d3ba45d31c651672125b2c2";
export interface PasskeyOwner {
    origin: string;
    rpId: string;
    publicKeyX: bigint;
}
type Assertion = {
    authenticatorData: Uint8Array;
    clientDataJSON: Uint8Array;
    signature: Uint8Array;
};
export declare const SIGNER_STARKNET = "0x0";
export declare const hexOf: (b: Uint8Array) => string;
export declare const SERVICE_CHALLENGE: RegExp;
export declare const challengeOf: (h: string) => Uint8Array<ArrayBuffer>;
export declare const webauthnSignerFelts: (o: PasskeyOwner) => bigint[];
export { toHex };
export declare const passkeySigner: (o: PasskeyOwner) => string[];
export declare const walletCalldata: (o: PasskeyOwner, guardian: string) => string[];
export declare const walletAddress: (o: PasskeyOwner, guardian: string, salt: string) => string;
export declare const clientDataOpening: (o: PasskeyOwner, h: string) => string;
export declare function webauthnOwnerSignature(o: PasskeyOwner, h: string, a: Assertion): bigint[];
