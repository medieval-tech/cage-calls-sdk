import { sha256 } from "@noble/hashes/sha256";
import { hash, shortString } from "starknet";
import { executionHash, ownerExecution } from "./execution.js";
import { recipientOf, sendingOf } from "./send.js";
import { sessionOf } from "./session.js";
export const MOVE_SECONDS = 3_600;
const [REVOKE, CANCEL] = ["revoke_session", "cancel_escape"].map((n) => BigInt(hash.getSelectorFromName(n)));
export function ownerCall(wallet, call) {
    const selector = BigInt(call.selector), felts = call.calldata.length;
    if (BigInt(call.to) === BigInt(wallet))
        return selector === REVOKE && felts === 1 ? "pause" : selector === CANCEL && felts === 0 ? "cancel" : null;
    return recipientOf(wallet, call) === null ? null : sendingOf(call);
}
const tagged = (what, chainId, wallet, ...rest) => hash.computePoseidonHashOnElements([shortString.encodeShortString(what), shortString.encodeShortString(chainId), wallet, ...rest]);
export const signingHash = (chainId, contracts, wallet, ask) => ask.kind === "delete" ? tagged("cagecalls delete account", chainId, wallet, ask.before) : ask.kind === "play" ? sessionOf(chainId, wallet, contracts, ask.sessionFor, ask.expiresAt, ask.sessionPub).hash : executionHash(chainId, wallet, ownerExecution(ask.call, ask.before, ask.nonce));
export const moveHash = (chainId, wallet, digest) => tagged("cagecalls app move", chainId, wallet, `0x${digest.slice(0, 32)}`, `0x${digest.slice(32)}`);
export const digestOf = (secret) => Array.from(sha256(new TextEncoder().encode(secret)), (x) => x.toString(16).padStart(2, "0")).join("");
