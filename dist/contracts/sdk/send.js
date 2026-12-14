import { getChecksumAddress, hash } from "starknet";
import { nftCalls, tokenCalls } from "./calls.js";
import { u256 } from "./league.js";
export const sendCall = (what, from, to) => ("token" in what ? tokenCalls(what.token).transfer(to, what.amount) : nftCalls(what.collection).transferFrom(from, to, what.tokenId));
export const sendingOf = ({ to, calldata }) => calldata.length === 3 ? { what: { token: to, amount: u256(calldata, 1) }, to: calldata[0] } : { what: { collection: to, tokenId: u256(calldata, 2) }, to: calldata[1] };
const [TRANSFER, TRANSFER_FROM] = ["transfer", "transfer_from"].map((n) => BigInt(hash.getSelectorFromName(n)));
export function recipientOf(wallet, c) {
    const selector = BigInt(c.selector), values = c.calldata.map(BigInt);
    const [to, low, high] = selector === TRANSFER && values.length === 3 ? values : selector === TRANSFER_FROM && values.length === 4 && values[0] === BigInt(wallet) ? values.slice(1) : [];
    return to !== undefined && low < 1n << 128n && high < 1n << 128n ? to : null;
}
export const fullAddress = (address) => getChecksumAddress(address);
export const shortAddress = (address) => fullAddress(address).replace(/^(.{6}).*(.{4})$/, "$1…$2");
export function parseAddress(text) {
    const t = text.trim(), mixed = /[a-f]/.test(t.slice(2)) && /[A-F]/.test(t);
    if (!/^0x[0-9a-fA-F]{1,64}$/.test(t) || BigInt(t) >= 1n << 251n || (mixed && fullAddress(t).slice(2) !== t.slice(2).padStart(64, "0")))
        return null;
    return { address: `0x${BigInt(t).toString(16)}`, whole: t.length === 66 };
}
