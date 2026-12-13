import { ec, hash, num } from "starknet";
import { signInTypedData } from "./migration.js";
import { webauthnOwnerSignature } from "./passkey.js";
import { readClient } from "./read.js";
import { SETTLE_BLOCKS, applyEvents, createReplay, decodeEvent } from "./replay.js";
export const ESCAPE_STATUSES = ["none", "waiting", "ready", "expired"];
const fail = (code, message, action) => Object.assign(new Error(message), { code, action });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function bounded(p, s) {
    let timer;
    return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(fail("timeout", `no answer within ${s} s`)), s * 1000); })]).finally(() => clearTimeout(timer));
}
export async function until(what, read, ok, secs = 90) {
    let err = "", seen = false;
    for (const end = Date.now() + secs * 1000; Date.now() < end; await sleep(1500)) {
        try {
            const v = await read();
            if (ok(v))
                return v;
            seen = true;
        }
        catch (e) {
            err = e.message;
        }
    }
    throw fail("timeout", `the chain did not show ${what} within ${secs} s (${seen ? "not shown yet" : err})`);
}
export const live = (s) => !!s && s.expiresAt * 1000 > Date.now();
const hexOf = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const challengeBytes = (h) => Uint8Array.from(h.replace(/^0x/, "").padStart(64, "0").match(/../g).map((x) => parseInt(x, 16)));
export function accountClient(c) {
    const fetcher = c.fetch ?? ((...a) => fetch(...a));
    const read = readClient(c.readApi, fetcher);
    async function api(method, path, body) {
        const res = await fetcher(`${c.service}${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
        const json = await res.json().catch(() => ({}));
        if (!res.ok)
            throw Object.assign(new Error(json.message ?? json.error ?? `${path} answered ${res.status}`), { status: res.status, error: json.error });
        return json;
    }
    const assert = async (challenge) => {
        const a = await c.passkey.get({ challenge: challengeBytes(challenge), rpId: c.rpId });
        return { raw: a, wire: { credentialId: hexOf(a.credentialId), authenticatorData: hexOf(a.authenticatorData), clientDataJSON: hexOf(a.clientDataJSON), signature: hexOf(a.signature) } };
    };
    const newPasskey = async () => {
        const { challenge } = await api("POST", "/passkey/register/begin", {});
        const r = await c.passkey.create({ challenge: challengeBytes(challenge), rpId: c.rpId });
        return { challenge, attestationObject: hexOf(r.attestationObject), createClientDataJSON: hexOf(r.clientDataJSON) };
    };
    const ownerSignature = async (me, h) => webauthnOwnerSignature({ origin: c.origin, rpId: c.rpId, publicKeyX: BigInt(`0x${me.publicKeyX}`) }, h, (await assert(h)).raw).map((x) => `0x${x.toString(16)}`);
    const mined = async (txHash) => {
        const receipt = await bounded(c.chain.waitForTransaction(txHash), 120);
        if (receipt.execution_status !== "SUCCEEDED")
            throw fail("reverted", `the transaction reverted: ${receipt.revert_reason ?? txHash}`);
        return receipt;
    };
    const ownerCall = async (me, entrypoint, calldata) => {
        const built = await api("POST", "/build", { calls: [{ to: me.address, selector: hash.getSelectorFromName(entrypoint), calldata }] });
        await mined((await api("POST", "/execute", { typedData: built.typedData, deploy: built.deploy, ownerSignature: await ownerSignature(me, built.hash) })).txHash);
    };
    const known = (me, nonce) => c.chain.callContract({ contractAddress: me.address, entrypoint: "is_valid_outside_execution_nonce", calldata: [nonce] }).then((r) => BigInt(r[0]) === 0n, () => null);
    async function store(me) {
        const key = `cagecalls:${me.address}`;
        let saved = {};
        try {
            saved = JSON.parse((await c.storage.get(key)) ?? "{}");
        }
        catch {
            saved = {};
        }
        return {
            get: () => saved,
            async keep(patch) {
                const next = { ...saved, ...patch };
                try {
                    await c.storage.set(key, JSON.stringify(next));
                }
                catch {
                    throw fail("storage", "this device cannot store its state; nothing was sent");
                }
                saved = next;
            },
        };
    }
    async function relay(me, s, name, match, calls, baseline) {
        if (!s.get().pending) {
            const base = await baseline(), session = s.get().session;
            const built = await api("POST", "/build", { calls, session: { sessionHash: session.sessionHash, cacheOwnerGuid: session.cacheOwnerGuid, expiresAt: session.expiresAt, sessionPub: session.pub } }).catch(async (e) => {
                if (e.error !== "session_outdated")
                    throw e;
                await s.keep({ session: undefined });
                throw fail("outdated", e.message, name);
            });
            const sig = ec.starkCurve.sign(built.hash, session.priv), m = built.typedData.message;
            await s.keep({ pending: { name, nonce: m.Nonce, before: Number(m["Execute Before"]), match, baseline: base, body: { typedData: built.typedData, deploy: built.deploy, session: { expiresAt: session.expiresAt, sessionPub: session.pub, cacheOwnerGuid: session.cacheOwnerGuid, ownerSessionSignature: session.ownerSessionSignature, sig: { r: num.toHex(sig.r), s: num.toHex(sig.s) } } } } });
        }
        const p = s.get().pending;
        let txHash, err = "";
        for (let i = 0; i < 4 && !txHash; i++) {
            try {
                txHash = (await api("POST", "/execute", p.body)).txHash;
            }
            catch (e) {
                err = e.message;
                if (e.status === 409) {
                    for (let w = 0; w < 30 && (await known(me, p.nonce)) !== true; w++)
                        await sleep(3000);
                    break;
                }
                if ((await known(me, p.nonce)) === true)
                    break;
                await sleep(2000);
            }
        }
        if (!txHash) {
            const consumed = await known(me, p.nonce);
            if (consumed === true)
                return { pending: p, receipt: null };
            if (consumed === false && Date.now() / 1000 > p.before + 120) {
                await s.keep({ pending: undefined });
                throw fail("expired", `${p.name} expired unsent; nothing was spent (${err})`, p.name);
            }
            throw fail("unsent", `${p.name} not sent (${err}); click again to resend the same signed action`, p.name);
        }
        const receipt = await bounded(c.chain.waitForTransaction(txHash), 120);
        if (receipt.execution_status !== "SUCCEEDED") {
            await s.keep({ pending: undefined });
            throw fail("reverted", `the transaction reverted: ${receipt.revert_reason ?? txHash}`, p.name);
        }
        return { pending: p, receipt };
    }
    const fromReceipts = new Map(), sealed = new Map();
    const blockHash = async (block) => {
        if (!sealed.has(block)) {
            const b = await bounded(c.chain.getBlock(block), 15).catch(() => null);
            if (b?.block_hash && b.status !== "PRE_CONFIRMED")
                sealed.set(block, b.block_hash);
        }
        return sealed.get(block);
    };
    async function poolView(match, player) {
        const indexed = await read("/v1/pool-events", { match });
        const indexedTx = new Set(indexed.map((e) => BigInt(e.transaction_hash)));
        const pending = [...fromReceipts.values()].flat().filter((e) => !indexedTx.has(BigInt(e.transaction_hash)));
        const events = [...indexed, ...pending].map((e) => decodeEvent(e, c.gacha)).filter((e) => e !== null && e.pool === BigInt(match));
        const hashes = new Map();
        for (const e of events)
            if (e.type === "ActionQueued" && e.kind === "strike" && !hashes.has(e.block)) {
                const h = await blockHash(e.block);
                if (h)
                    hashes.set(e.block, h);
            }
        const state = applyEvents(createReplay(BigInt(match)), events, hashes), me = BigInt(player);
        const mine = state.actions.filter((a) => BigInt(a.player) === me), p = state.players.get(`0x${me.toString(16)}`), last = mine.at(-1)?.id ?? 0n;
        const ahead = state.actions.filter((a) => a.id > state.settled && a.id <= last), mintsAt = Math.max(0, ...ahead.map((a) => (a.kind === "strike" ? a.block + SETTLE_BLOCKS : 0)));
        return { tickets: p?.tickets ?? 0, escrow: p?.escrow ?? null, kept: p?.kept ?? null, count: mine.length, last, cursor: state.cursor, settled: state.settled, ahead: ahead.length, mintsAt, head: ahead.length ? await c.chain.getBlockNumber() : 0 };
    }
    const myMigration = (player) => read("/v1/migration", { new: player });
    const myPick = async (match, player) => (await read("/v1/picks", { match, player }))[0] ?? null;
    const queued = async (match, player) => String((await poolView(match, player)).count);
    const actionShown = (match, player, base) => until("the action", () => poolView(match, player), (v) => v.count >= Number(base) + 1 && v.cursor >= v.last);
    const none = async () => "";
    const token = (entrypoint, player) => c.chain.callContract({ contractAddress: c.calls, entrypoint, calldata: [player] });
    const callsBalance = async (player) => { const [low, high] = (await token("balance_of", player)).map(BigInt); return low + (high << 128n); };
    const nextFaucetAt = async (player) => Number(BigInt((await token("next_faucet_at", player))[0]));
    const effects = {
        pick: { baseline: none, done: (match, player) => until("the pick", () => myPick(match, player), (p) => p !== null) },
        claim: { baseline: none, done: (match, player) => until("the claim", () => myPick(match, player), (p) => p !== null && p.claim.kind !== "unclaimed") },
        settleClaim: { baseline: none, done: (match, player) => until("the tickets", () => myPick(match, player), (p) => p?.claim.kind === "settled") },
        strike: { baseline: queued, done: actionShown },
        keep: { baseline: queued, done: actionShown },
        link: { baseline: none, done: (_m, player) => until("the link", () => myMigration(player), (m) => m !== null) },
        migrate: {
            baseline: async (_m, player) => String((await myMigration(player))?.relicsMoved.length ?? 0),
            done: (_m, player, base) => until("the relics moved", () => myMigration(player), (m) => (m?.relicsMoved.length ?? 0) > Number(base)),
        },
        faucet: {
            baseline: async (_m, player) => String(await callsBalance(player)),
            done: (_m, player, base) => until("the CALLS", () => callsBalance(player), (b) => b > BigInt(base)),
        },
        settle: {
            baseline: async (match, player) => String((await poolView(match, player)).settled),
            done: (match, player, base) => until("the settlement", () => poolView(match, player), (v) => v.settled >= BigInt(base) + 1n),
        },
    };
    async function act(me, s, name, match, calls, say) {
        say(`${name}: no passkey prompt`, { action: name, stage: "sending" });
        const { pending, receipt } = await relay(me, s, name, match, calls, () => effects[name].baseline(match, me.address));
        if (receipt)
            fromReceipts.set(receipt.transaction_hash, receipt.events.map((e) => ({ ...e, block_number: receipt.block_number ?? 0, block_hash: receipt.block_hash ?? "", transaction_hash: receipt.transaction_hash })));
        say(`${pending.name} confirmed; reading the chain`, { action: pending.name, stage: "confirming" });
        await effects[pending.name].done(pending.match, me.address, pending.baseline);
        await s.keep({ pending: undefined });
        const asked = pending.name === name && pending.match === match;
        say(`${pending.name} done${asked ? "" : `; click ${name} again`}`, { action: pending.name, stage: "done", again: asked ? undefined : name });
        return asked;
    }
    return {
        read, store, act, poolView, myPick, callsBalance, nextFaucetAt,
        sendCode: (email) => api("POST", "/auth/email-otp/send-verification-otp", { email, type: "sign-in" }),
        signInWithCode: (email, otp) => api("POST", "/auth/sign-in/email-otp", { email, otp }),
        signOut: () => api("POST", "/auth/sign-out", {}),
        async signInWithController(chainId, controller) {
            const { challenge } = await api("POST", "/auth/controller/challenge", {});
            await api("POST", "/auth/controller/sign-in", { controller: controller.address, challenge, signature: await controller.signMessage(signInTypedData(chainId, c.origin, controller.address, challenge)) });
        },
        providers: async () => (await api("GET", "/providers")).providers,
        socialSignInUrl: async (provider, back) => (await api("POST", "/auth/sign-in/social", { provider, callbackURL: back, errorCallbackURL: back })).url,
        async wallet() {
            try {
                const w = await api("GET", "/wallet");
                return { signedIn: true, me: w.address ? w : null };
            }
            catch (e) {
                if (e.status === 401)
                    return { signedIn: false, me: null };
                throw e;
            }
        },
        createPasskey: async () => api("POST", "/passkey/register/finish", await newPasskey()),
        async openSession(me, s) {
            const priv = `0x${hexOf(ec.starkCurve.utils.randomPrivateKey())}`, pub = ec.starkCurve.getStarkKey(priv);
            const b = await api("POST", "/session/begin", { sessionPublicKey: pub });
            await s.keep({ session: { priv, pub, expiresAt: b.expiresAt, sessionHash: b.sessionHash, cacheOwnerGuid: b.cacheOwnerGuid, ownerSessionSignature: await ownerSignature(me, b.sessionHash) } });
        },
        async revokeSession(me, s) { await ownerCall(me, "revoke_session", [s.get().session.sessionHash]); await s.keep({ session: undefined }); },
        async beginRecovery() { const p = await newPasskey(); await mined((await api("POST", "/recovery/begin", { ...p, proof: (await assert(p.challenge)).wire })).txHash); },
        cancelRecovery: (me) => ownerCall(me, "cancel_escape", []),
        async finishRecovery() {
            let r = await api("POST", "/recovery/finish", {});
            if (r.txHash) {
                await mined(r.txHash);
                r = await api("POST", "/recovery/finish", {});
            }
            return r.adopted === true;
        },
    };
}
