import { call } from "./calls.js";
export const CALLS_DECIMALS = 18, FAUCET_AMOUNT = 1000n * 10n ** 18n;
export const faucet = (token) => call(token, "faucet", []);
