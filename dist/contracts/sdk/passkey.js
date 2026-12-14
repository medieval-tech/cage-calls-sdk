import { p256 } from "@noble/curves/p256";
import { sha256 } from "@noble/hashes/sha256";
import { hash } from "starknet";
export const READY_CLASS_HASH = "0x73414441639dcd11d1846f287650a00c60c416b9d3ba45d31c651672125b2c2";
const SIGNER_WEBAUTHN = 4n, OPTION_SOME = "0x0";
export const SIGNER_STARKNET = "0x0";
const utf8 = (t) => new TextEncoder().encode(t);
const hexOf = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const b64url = (b) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const bytesToBig = (b) => (b.length === 0 ? 0n : BigInt(`0x${hexOf(b)}`));
const u256 = (v) => [v & ((1n << 128n) - 1n), v >> 128n];
const byteSpan = (b) => [BigInt(b.length), ...[...b].map(BigInt)];
export const SERVICE_CHALLENGE = /^[0-9a-f]{74}$/;
export const challengeOf = (h) => Uint8Array.from({ length: 32 }, (_, i) => Number((BigInt(h) >> BigInt(8 * (31 - i))) & 0xffn));
export const webauthnSignerFelts = (o) => [...byteSpan(utf8(o.origin)), ...u256(bytesToBig(sha256(utf8(o.rpId)))), ...u256(o.publicKeyX)];
export const toHex = (v) => `0x${BigInt(v).toString(16)}`;
export const passkeySigner = (o) => [SIGNER_WEBAUTHN, ...webauthnSignerFelts(o)].map(toHex);
export const walletCalldata = (o, guardian) => [...passkeySigner(o), OPTION_SOME, SIGNER_STARKNET, toHex(guardian)];
export const walletAddress = (o, guardian, salt) => toHex(hash.calculateContractAddressFromHash(salt, READY_CLASS_HASH, walletCalldata(o, guardian), 0));
export const clientDataOpening = (o, h) => `{"type":"webauthn.get","challenge":"${b64url(challengeOf(h))}","origin":"${o.origin}"`;
export function webauthnOwnerSignature(o, h, a) {
    const opening = clientDataOpening(o, h), json = new TextDecoder().decode(a.clientDataJSON);
    if (!json.startsWith(opening))
        throw new Error("client data does not open as the account expects");
    const rest = json.slice(opening.length);
    const outro = rest === "}" ? new Uint8Array() : utf8(rest);
    const digest = sha256(new Uint8Array([...a.authenticatorData, ...sha256(a.clientDataJSON)]));
    const sig = p256.Signature.fromDER(hexOf(a.signature)).normalizeS();
    let yParity = -1;
    for (const bit of [0, 1])
        if (sig.addRecoveryBit(bit).recoverPublicKey(digest).toAffine().x === o.publicKeyX)
            yParity = bit;
    if (yParity < 0)
        throw new Error("assertion not signed by the passkey");
    return [SIGNER_WEBAUTHN, ...webauthnSignerFelts(o), ...byteSpan(outro), BigInt(a.authenticatorData[32]), bytesToBig(a.authenticatorData.subarray(33, 37)), ...u256(sig.r), ...u256(sig.s), BigInt(yParity)];
}
