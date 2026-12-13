export declare const READY_CLASS_HASH = "0x73414441639dcd11d1846f287650a00c60c416b9d3ba45d31c651672125b2c2";
export interface PasskeyOwner {
    origin: string;
    rpId: string;
    publicKeyX: bigint;
}
export type Assertion = {
    authenticatorData: Uint8Array;
    clientDataJSON: Uint8Array;
    signature: Uint8Array;
};
export declare const challengeOf: (h: string) => Uint8Array<ArrayBuffer>;
export declare const webauthnSignerFelts: (o: PasskeyOwner) => bigint[];
export declare function webauthnOwnerSignature(o: PasskeyOwner, h: string, a: Assertion): bigint[];
