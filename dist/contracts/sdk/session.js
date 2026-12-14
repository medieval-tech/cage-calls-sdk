import { ec, hash, shortString } from "starknet";
import { moveMethods } from "./migration.js";
import { webauthnSignerFelts } from "./passkey.js";
export const SESSION_SECONDS = 30 * 86_400;
const methodsOf = (d) => [...d.tokens.map((token) => [token, "approve"]), [d.calls, "faucet"], [d.league, "pick"], [d.league, "claim"], [d.league, "settle_claim"], [d.league, "redeem_snapshot"],
    [d.gacha, "strike"], [d.gacha, "keep"], [d.gacha, "settle"], [d.gacha, "deliver"], ...moveMethods(d)];
const { poseidonHash, poseidonHashMany } = ec.starkCurve, selector = (name) => BigInt(hash.getSelectorFromName(name)), short = (t) => BigInt(shortString.encodeShortString(t)), hex = (v) => `0x${v.toString(16)}`;
const SESSION_TYPE = selector('"Session"("Expires At":"timestamp","Allowed Methods":"merkletree","Metadata":"string","Session Key":"felt")'), METHOD_TYPE = selector('"Allowed Method"("Contract Address":"ContractAddress","selector":"selector")');
const DOMAIN_TYPE = selector('"StarknetDomain"("name":"shortstring","version":"shortstring","chainId":"shortstring","revision":"shortstring")');
const pair = (a, b) => (b === undefined ? a : a < b ? poseidonHash(a, b) : poseidonHash(b, a));
const above = (nodes) => Array.from({ length: Math.ceil(nodes.length / 2) }, (_, i) => pair(nodes[2 * i], nodes[2 * i + 1]));
const rootOf = (nodes) => (nodes.length === 1 ? nodes[0] : rootOf(above(nodes)));
const proofOf = (nodes, i) => (nodes.length === 1 ? [] : [...nodes.slice(i ^ 1, (i ^ 1) + 1), ...proofOf(above(nodes), i >> 1)]);
export const inSession = (contracts, c) => methodsOf(contracts).some(([to, m]) => BigInt(to) === BigInt(c.to) && selector(m) === BigInt(c.selector));
export function sessionOf(chainId, account, contracts, expiresAt, sessionPub) {
    const methods = methodsOf(contracts).map(([to, m]) => [BigInt(to), selector(m)]), leaves = methods.map((m) => poseidonHashMany([METHOD_TYPE, ...m]));
    const session = { expiresAt: BigInt(expiresAt), allowedMethodsRoot: rootOf(leaves), metadataHash: 0n, sessionKeyGuid: keyGuid(sessionPub) };
    const domain = poseidonHashMany([DOMAIN_TYPE, short("SessionAccount.session"), short("1"), short(chainId), 1n]);
    const proofFor = (c) => {
        const i = methods.findIndex(([to, m]) => to === BigInt(c.to) && m === BigInt(c.selector));
        if (i < 0)
            throw new Error("this call is not a play-session method");
        return proofOf(leaves, i);
    };
    return { session, hash: hex(poseidonHashMany([short("StarkNet Message"), domain, BigInt(account), poseidonHashMany([SESSION_TYPE, ...Object.values(session)])])), proofFor };
}
export const sessionMessage = (execHash, sessionHash, cacheOwnerGuid) => hex(poseidonHashMany([BigInt(execHash), BigInt(sessionHash), cacheOwnerGuid]));
export const keyGuid = (publicKey) => poseidonHash(short("Starknet Signer"), BigInt(publicKey));
export const passkeyGuid = (o) => poseidonHashMany([short("Webauthn Signer"), ...webauthnSignerFelts(o)]);
