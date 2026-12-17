import { call } from "./calls.js";
export const CALLS_DECIMALS = 18, FAUCET_AMOUNT = 1000000000000000000000n;
export const faucet = (token) => call(token, "faucet", []);
