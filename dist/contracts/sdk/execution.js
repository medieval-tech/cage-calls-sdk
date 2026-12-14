import { OutsideExecutionTypesV2, ec, hash, shortString, typedData } from "starknet";
const ANY_CALLER = "0x414e595f43414c4c4552", randomNonce = () => `0x${Array.from(ec.starkCurve.utils.randomPrivateKey(), (x) => x.toString(16).padStart(2, "0")).join("").replace(/^0+/, "")}`;
export const OWNER_SECONDS = 300;
export const executionMessage = (chainId, e) => ({
    types: OutsideExecutionTypesV2, primaryType: "OutsideExecution",
    domain: { name: "Account.execute_from_outside", version: "2", chainId, revision: "1" },
    message: { Caller: e.caller, Nonce: e.nonce, "Execute After": e.executeAfter, "Execute Before": e.executeBefore, Calls: e.calls.map((c) => ({ To: c.to, Selector: c.selector, Calldata: c.calldata })) },
});
export const executionHash = (chainId, account, e) => typedData.getMessageHash(executionMessage(chainId, e), account);
export function executionOf(t, chainId) {
    const m = t?.message, d = t?.domain, felt = (x) => BigInt(/^0x/i.test(String(x)) ? String(x) : shortString.encodeShortString(String(x)));
    if (t?.primaryType !== "OutsideExecution" || d?.name !== "Account.execute_from_outside" || String(d.version) !== "2" || !Array.isArray(m?.Calls) || felt(d.chainId) !== felt(chainId))
        throw new Error("not an outside execution for this chain");
    return { caller: String(m.Caller), nonce: String(m.Nonce), executeAfter: String(m["Execute After"]), executeBefore: String(m["Execute Before"]),
        calls: m.Calls.map((c) => ({ to: String(c.To), selector: String(c.Selector), calldata: c.Calldata.map(String) })) };
}
export const sameCalls = (...sides) => { const [a, b] = sides.map((calls) => JSON.stringify(calls.map((c) => [c.to, c.selector, ...c.calldata].map((v) => String(BigInt(v)))))); return a === b; };
export const buildMessage = (sessionHash) => hash.computePoseidonHashOnElements([shortString.encodeShortString("CAGECALLS_BUILD"), sessionHash]);
export const ownerExecution = (call, before, nonce = randomNonce()) => ({ caller: ANY_CALLER, nonce, executeAfter: "0x1", executeBefore: `0x${before.toString(16)}`, calls: [call] });
export const walletCall = (wallet, entrypoint, calldata = []) => ({ to: wallet, selector: hash.getSelectorFromName(entrypoint), calldata });
