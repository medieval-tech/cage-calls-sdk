import { ec, hash } from "starknet";
import { MOVE_SECONDS, digestOf, moveHash, signingHash } from "./ask.js";
import { MAX_CALLS, gachaCalls, leagueCalls } from "./calls.js";
import { OWNER_SECONDS, PLAY_SECONDS, executionHash, executionMessage, executionOf, outsideExecution, ownerExecution, sameCalls, walletCall } from "./execution.js";
import { readFeed } from "./feed.js";
import { ODDS_MOVED, bytesOf, hex, pair, u256 } from "./league.js";
import { eventKeys, linkTypedData, signInTypedData } from "./migration.js";
import { SERVICE_CHALLENGE, challengeOf, hexOf, walletAddress, webauthnOwnerSignature } from "./passkey.js";
import { PRE_CONFIRMED } from "./chain.js";
import { readClient } from "./read.js";
import { SETTLE_BLOCKS, poolView } from "./replay.js";
import { fullAddress, parseAddress, sendCall } from "./send.js";
import { SETTLE, settlePools, withSettles } from "./settles.js";
import { SESSION_SECONDS, inSession, keyGuid, passkeyGuid, sessionMessage, sessionOf } from "./session.js";
export const ESCAPE_STATUSES = ["none", "waiting", "ready", "expired"];
export const escapeOf = (felts) => { const status = felts ? ESCAPE_STATUSES[Number(BigInt(felts.at(-1)))] : "none"; return { status, readyAt: status === "none" ? null : Number(BigInt(felts[0])) }; };
export const claimsKey = (address) => `cagecalls:claims:${hex(address)}`;
export const playSigned = ({ priv, pub: sessionPub, sessionHash, expiresAt, cacheOwnerGuid, ownerSessionSignature }, sessionFor, execution) => {
    const { r, s } = ec.starkCurve.sign(sessionMessage(execution, sessionHash, BigInt(cacheOwnerGuid)), priv);
    return { sessionFor, expiresAt, sessionPub, cacheOwnerGuid, ownerSessionSignature, sig: { r: hex(r), s: hex(s) } };
};
const SRC6 = "0x2ceccef7f994940b3962a6c67e0ba4fcd37df7d131417c604f91e03caecc1cd", EXECUTED = hash.getSelectorFromName("TransactionExecuted"), GUARDIAN_DROPPED = hash.getSelectorFromName("GuardianEscapedGuid"), notOnChain = (e) => /contract not found/i.test(e.message);
const fail = (code, message, action) => Object.assign(new Error(message), { code, action });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function bounded(p, s) {
    let timer;
    return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(fail("timeout", `no answer within ${s} s`)), s * 1000); })]).finally(() => clearTimeout(timer));
}
export async function until(what, read, ok, secs = 90, rest = (_v) => 0) {
    const end = Date.now() + secs * 1000;
    let err = "", seen = false, looks = 0, ahead = 0;
    for (let last = false; !last; last || (await sleep(Math.max(++looks > 40 ? 1500 : 500, ahead)))) {
        last = Date.now() >= end;
        ahead = 0;
        try {
            const v = await bounded(read(), 15);
            if (ok(v))
                return v;
            seen = true;
            ahead = rest(v);
        }
        catch (e) {
            err = e.message;
        }
    }
    throw fail("timeout", `the chain did not show ${what} within ${secs} s (${seen ? "not shown yet" : err})`);
}
export const untilBlock = (chain, block) => until(`block ${block}`, () => chain.getBlockNumber(), (n) => n >= block, 120, (n) => Math.min(block - n - 1, SETTLE_BLOCKS - 1) * 1500);
export const live = (s) => !!s && s.expiresAt * 1000 > Date.now();
const AUTH_DATA = [0x68, ...new TextEncoder().encode("authData")];
const createdCredential = (attestation) => {
    const at = attestation.findIndex((_, i) => AUTH_DATA.every((b, j) => attestation[i + j] === b)) + AUTH_DATA.length, wide = attestation[at] === 0x59, start = at + (wide ? 3 : 2);
    const auth = attestation.subarray(start, start + (wide ? (attestation[at + 1] << 8) | attestation[at + 2] : attestation[at + 1]));
    return hexOf(auth.subarray(55, 55 + ((auth[53] << 8) | auth[54])));
};
const serviceChallenge = (h) => { if (!SERVICE_CHALLENGE.test(h))
    throw fail("swapped", "the service asked the passkey to sign something other than its own challenge; nothing was signed"); return bytesOf(h); };
export function accountClient(c) {
    const fetcher = c.fetch ?? ((...a) => fetch(...a));
    const read = readClient(c.readApi, fetcher), feed = readFeed(c.readApi, fetcher);
    async function api(method, path, body) {
        const res = await fetcher(`${c.service}${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
        if (res.ok)
            return res.json();
        const json = await res.json().catch(() => null);
        throw Object.assign(new Error(json?.message ?? json?.error ?? `${path} answered ${res.status}`), { status: res.status, error: json?.error });
    }
    const { chainId, gacha } = c.deployment, sessionFor = c.sessionFor ?? "player";
    const hashOf = (wallet, ask) => (ask.kind === "create" || ask.kind === "move" ? null : signingHash(chainId, c.deployment, wallet, ask));
    const here = async (p, wallet, ask, known) => {
        const prove = async (challenge, id) => {
            const a = await p.get({ challenge, rpId: c.rpId, ...(id ? { credentialId: bytesOf(id) } : {}) });
            return { credentialId: hexOf(a.credentialId), authenticatorData: hexOf(a.authenticatorData), clientDataJSON: hexOf(a.clientDataJSON), signature: hexOf(a.signature) };
        };
        if (ask.kind !== "create")
            return prove(challengeOf(hashOf(wallet, ask)), known?.credentialId);
        const { challenge, email } = known?.challenge ? known : await api("POST", "/passkey/register/begin", {}), signed = serviceChallenge(challenge);
        const r = await p.create({ challenge: signed, rpId: c.rpId, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: email } }), made = { challenge, attestationObject: hexOf(r.attestationObject), createClientDataJSON: hexOf(r.clientDataJSON) };
        return ask.recover ? { ...made, proof: await prove(signed, createdCredential(r.attestationObject)) } : made;
    };
    const inTab = async (open, wallet, ask) => {
        if (!open)
            throw new Error("accountClient was given no open, so it cannot open the site in a browser tab");
        const secret = hexOf(ec.starkCurve.utils.randomPrivateKey()), { code } = await api("POST", "/app/ask", { ask, lock: digestOf(secret), back: c.back });
        const signs = hashOf(wallet, ask), once = /[?&]r=([0-9a-f]{64})$/.exec((await open(`${c.origin}/#/app?code=${code}${signs ? `&signs=${signs}` : ""}`)) ?? "")?.[1];
        if (!once)
            throw fail("not_back", ask.kind === "move" ? "the move did not come back to the app; read the Controller's link to see what moved" : "the passkey step did not come back to the app; nothing was sent");
        return ask.kind === "move" ? null : (await api("POST", "/app/take", { code, secret, once })).answer;
    };
    let ran = { tx: "" };
    const receipt = (tx, secs = 120) => until("the transaction", () => c.chain.getTransactionReceipt(tx), (r) => !!r?.execution_status, secs);
    const onChain = async (call, block) => {
        if (!block && ran.tx)
            await (ran.seen ??= bounded(receipt(ran.tx, 3), 3).catch(() => { }));
        return c.chain.callContract(call, block ?? PRE_CONFIRMED);
    };
    const passkey = (owner, ask) => (c.passkey === "tab" ? inTab(c.open, owner?.address ?? null, ask) : here(c.passkey, owner?.address ?? null, ask, { challenge: null, credentialId: owner?.credentialId ?? null }));
    const created = (recover) => passkey(null, { kind: "create", recover });
    const passkeyOf = (x) => ({ origin: c.origin, rpId: c.rpId, publicKeyX: BigInt(`0x${x}`) }), ownerOf = (me) => passkeyOf(me.publicKeyX);
    const wrongWallet = () => fail("wrong_wallet", "the service named a wallet that is not this passkey's; nothing was signed");
    async function checkWallet(me) {
        const { guardian } = c.deployment;
        const born = (() => { try {
            return BigInt(walletAddress(passkeyOf(me.deployKeyX), guardian, me.salt));
        }
        catch {
            return null;
        } })();
        if (born !== BigInt(me.address))
            throw wrongWallet();
        const guids = (entrypoint, atBirth) => onChain({ contractAddress: me.address, entrypoint, calldata: [] }).then((r) => r.slice(1).map(BigInt).join(), (e) => { if (notOnChain(e))
            return String(atBirth); throw e; });
        const [owners, guardians] = await Promise.all([guids("get_owners_guids", passkeyGuid(passkeyOf(me.deployKeyX))), guids("get_guardians_guids", keyGuid(guardian))]);
        if (guardians !== String(keyGuid(guardian)))
            throw wrongWallet();
        if (owners !== String(passkeyGuid(ownerOf(me))))
            throw fail("other_passkey", "this wallet now belongs to another passkey; nothing was signed");
    }
    const signatureOf = (me, ask, a) => webauthnOwnerSignature(ownerOf(me), hashOf(me.address, ask), { authenticatorData: bytesOf(a.authenticatorData), clientDataJSON: bytesOf(a.clientDataJSON), signature: bytesOf(a.signature) }).map(hex);
    const ownerSignature = async (me, ask) => signatureOf(me, ask, await passkey(me, ask));
    const newSession = async (secs, sessionFor) => { const priv = `0x${hexOf(ec.starkCurve.utils.randomPrivateKey())}`, pub = ec.starkCurve.getStarkKey(priv); return { priv, play: { kind: "play", sessionFor, sessionPub: pub, expiresAt: await inSeconds(secs) } }; };
    const keepSession = (me, s, priv, play, ownerSessionSignature) => s.keep({ owner: me.publicKeyX, session: { priv, pub: play.sessionPub, expiresAt: play.expiresAt, sessionHash: sessionOf(chainId, me.address, c.deployment, sessionFor, play.expiresAt, play.sessionPub).hash, cacheOwnerGuid: hex(passkeyGuid(ownerOf(me))), ownerSessionSignature } });
    const receiptFallback = async (txHash) => {
        const r = await receipt(txHash);
        await feed.reread();
        return r.execution_status === "SUCCEEDED" ? null : (r.revert_reason ?? txHash);
    };
    const mined = async (txHash) => {
        const pushed = await feed.ran(txHash), why = pushed ? pushed.failed : await receiptFallback(txHash);
        if (why !== null)
            throw fail(String(why).includes(ODDS_MOVED) ? "odds_moved" : "reverted", `the transaction reverted: ${why}`);
        if (pushed)
            ran = { tx: txHash };
    };
    const recovery = async (address) => escapeOf(await onChain({ contractAddress: address, entrypoint: "get_escape_and_status", calldata: [] }).catch((e) => { if (notOnChain(e))
        return null; throw e; }));
    const inSeconds = async (secs) => Number((await latest()).block.timestamp) + secs;
    const known = (address, nonce, block) => onChain({ contractAddress: address, entrypoint: "is_valid_outside_execution_nonce", calldata: [nonce] }, block).then((r) => BigInt(r[0]) === 0n, (e) => (notOnChain(e) ? false : null));
    const byOwner = async (me, call) => {
        const { block: { block_number: from, timestamp } } = await latest(), before = Number(timestamp) + OWNER_SECONDS, e = ownerExecution(call, before), hash = executionHash(chainId, me.address, e);
        return { hash, from, nonce: e.nonce, before, body: { typedData: executionMessage(chainId, e), ownerSignature: await ownerSignature(me, { kind: "call", call, before, nonce: e.nonce }) } };
    };
    let sealed;
    const latest = async () => (sealed = { block: await c.chain.getBlock(await c.chain.getBlockNumber()), at: Date.now(), up: performance.now() });
    const BLOCK_SECONDS = 1.8;
    const chainNow = async (most = Infinity) => {
        const kept = sealed ?? (await latest()), age = (Date.now() - kept.at) / 1000;
        const { block, at } = age <= most && Math.abs(age - (performance.now() - kept.up) / 1000) < 1 ? kept : await latest(), since = (Date.now() - at) / 1000;
        return { block: Number(block.block_number) + Math.floor(since / BLOCK_SECONDS), time: Math.floor(Number(block.timestamp) + since) };
    };
    const endOf = async (address, p) => {
        const { block } = await latest(), over = Number(block.timestamp) > p.before;
        if ("hash" in p)
            return (await eventKeys(c.chain, address, [[EXECUTED], [p.hash]], p.from, { block_hash: block.block_hash })).length ? "ran" : over ? "never" : "open";
        return over && (await known(address, p.nonce, block.block_number)) === false ? "never" : "open";
    };
    const notDone = (name, err, end, reason) => Object.assign(end === "never" ? fail("expired", `${name} expired unsent; nothing was spent (${err})`, name) : fail("unsent", `${name} is not confirmed (${err || "not on chain yet"}); tap again to resend the same signed one`, name), { reason });
    const undone = (e) => e.code === "reverted" || e.code === "odds_moved";
    const landed = (me, action, nonce, txHash) => mined(txHash).catch(async (e) => {
        if (undone(e) && (await known(me.address, nonce)) === true)
            return feed.reread();
        throw Object.assign(e, { action });
    });
    const signer = (p) => p.body.session?.sessionPub;
    const submit = async (address, p, again) => {
        let err = "", reason, status;
        for (let i = 0; i < 4; i++) {
            try {
                return { txHash: (await api("POST", "/execute", p.body)).txHash, err };
            }
            catch (e) {
                err = e.message;
                reason = e.error;
                status = e.status;
                sealed = undefined;
                if (e.status >= 400 && e.status < 500 && e.error !== "paymaster")
                    break;
                if (e.status === 409 && e.error === "paymaster" && again && (await known(address, p.nonce)) === false) {
                    p = await again();
                    continue;
                }
                if (e.status === 409 && e.error === "paymaster") {
                    for (let w = 0; w < 30 && (await known(address, p.nonce)) !== true; w++)
                        await sleep(3000);
                    break;
                }
                if ((await known(address, p.nonce)) === true)
                    break;
                await sleep(2000);
            }
        }
        return { err, reason, status, by: signer(p) };
    };
    const shown = async (what, post, read) => {
        const r = await post.catch((e) => e), err = r.txHash ? await mined(r.txHash).then(() => null, (e) => e) : r;
        if (err && (r.txHash || (r.status < 500 && !(r.status === 409 && r.error === "paymaster")))) {
            if (await read().catch(() => false))
                return;
            throw err;
        }
        await until(what, read, Boolean).catch((e) => { throw err ?? e; });
    };
    const addressIn = (text) => parseAddress(text) ?? (() => { throw fail("not_address", "this address is not valid; copy it again"); })();
    async function checkAddress(me, text) {
        const { address, whole } = addressIn(text);
        if (address === hex(me.address))
            throw fail("own_wallet", "this is your own wallet");
        const says = BigInt(address) === 0n ? "other" : await onChain({ contractAddress: address, entrypoint: "supports_interface", calldata: [SRC6] }).then((r) => (BigInt(r[0]) === 1n ? "wallet" : "other"), (e) => { if (notOnChain(e))
            return "unused"; if (/entry ?point/i.test(e.message))
            return "other"; throw e; });
        if (says === "other")
            throw fail("not_wallet", "this is not a wallet; anything sent there is lost");
        if (says === "unused" && !whole)
            throw fail("cut_address", "no wallet has this address, and part of it may be missing; paste all 64 digits after 0x");
        return { address: fullAddress(address), used: says === "wallet" };
    }
    const stored = async (step) => { try {
        return await step();
    }
    catch {
        throw fail("storage", "this device cannot store its state; nothing was sent");
    } };
    const walletKey = (me) => `cagecalls:${hex(me.address)}`;
    const kept = {};
    async function store(me) {
        if (!sealed)
            void latest().catch(() => { });
        const key = walletKey(me), v = kept[key] ??= { saved: {}, last: Promise.resolve() };
        const turn = (step) => v.last = v.last.then(step, step);
        const onDevice = async () => JSON.parse(await c.storage.get(key) ?? "{}");
        const refresh = () => stored(() => turn(async () => { v.saved = await onDevice(); }));
        await refresh().catch(() => { });
        const mine = () => v.saved.owner === me.publicKeyX;
        return {
            mine, refresh,
            get: () => (mine() ? v.saved : { ...v.saved, session: undefined }),
            keep: (patch) => stored(() => turn(async () => { const next = { ...(await onDevice()), ...patch }; await c.storage.set(key, JSON.stringify(next)); v.saved = next; })),
            clearPending: (nonce) => turn(async () => {
                const now = await onDevice().catch(() => ({})), without = (x) => (x.pending?.nonce === nonce ? { ...x, pending: undefined } : x), after = without(now);
                v.saved = without(v.saved);
                if (after !== now)
                    await c.storage.set(key, JSON.stringify(after)).catch(() => { });
            }),
        };
    }
    const sendsOf = (me) => `cagecalls-send:${hex(me.address)}:`;
    const openSends = (me) => stored(async () => {
        const texts = await Promise.all((await c.storage.keys(sendsOf(me))).map((k) => c.storage.get(k)));
        return texts.filter((t) => t !== null).map((t) => JSON.parse(t)).sort((a, b) => a.before - b.before);
    });
    const otherOpen = async (me, nonce) => (await openSends(me)).some((p) => p.nonce !== nonce);
    const forget = (me, p) => c.storage.remove(sendsOf(me) + p.nonce);
    const stillOpen = () => fail("unsent", "an earlier send is not confirmed yet; check that one first", "send");
    async function checkSend(me, p) {
        const { txHash, err, reason } = p.body ? await submit(me.address, { nonce: p.nonce, body: p.body }) : { txHash: undefined, err: "never posted", reason: undefined }, read = () => endOf(me.address, p);
        const end = await (txHash ? until("the send", read, (v) => v !== "open") : read()).catch(() => "open");
        if (end !== "open")
            await forget(me, p).catch(() => { });
        if (end !== "ran")
            throw notDone("send", err, end, reason);
    }
    async function send(me, what, to, anyway = false) {
        const call = sendCall(what, me.address, addressIn(to).address);
        if (await otherOpen(me))
            throw stillOpen();
        if (!(await checkAddress(me, to)).used && !anyway)
            throw fail("unused_address", "no wallet has been used at this address; nothing was sent");
        if (!(await holds(me.address, what)))
            throw fail("not_held", "this wallet does not hold that any more; nothing was sent");
        const p = { call, ...(await byOwner(me, call)) };
        const save = (x) => stored(() => c.storage.set(sendsOf(me) + p.nonce, JSON.stringify(x)));
        await save({ ...p, body: undefined });
        if (await otherOpen(me, p.nonce)) {
            await stored(() => forget(me, p));
            throw stillOpen();
        }
        await save(p);
        await checkSend(me, p);
    }
    function signed(me, s, name, calls, before, nonce) {
        const session = s.get().session;
        if (!session)
            throw fail("outdated", "unlock play first; nothing was signed", name);
        if (!calls.every((x) => inSession(c.deployment, sessionFor, x)))
            throw fail("not_allowed", `not a ${sessionFor} session's call; nothing was signed`, name);
        const e = outsideExecution(calls, before, nonce);
        return { nonce: e.nonce, before, body: { typedData: executionMessage(chainId, e), session: playSigned(session, sessionFor, executionHash(chainId, me.address, e)) } };
    }
    async function signedPlay(me, s, name, calls, again) {
        const [pool] = settlePools(calls, gacha), match = `${BigInt(pool ?? 0)}`, queue = pool ? await feed.until("/v1/pool-events", { match }, (events) => poolView(events, gacha, match, me.address).waiting, 2).catch(() => null) : null;
        const { block, time } = await chainNow(queue?.some((a) => a.kind === "strike") ? 20 : Infinity);
        return signed(me, s, name, pool && queue ? withSettles(calls, gacha, pool, block, queue) : calls, Math.min(time + PLAY_SECONDS, again ? again.before - 1 : Infinity), again?.nonce);
    }
    const pendingCalls = (p) => executionOf(p.body.typedData, chainId).calls.filter((x) => !(BigInt(x.to) === BigInt(gacha) && BigInt(x.selector) === SETTLE));
    async function relay(me, s, name, match, calls, sent) {
        const reserve = async () => {
            await s.refresh();
            const p = s.get().pending;
            if (p)
                return p;
            const pending = { name, match, ...await signedPlay(me, s, name, calls) };
            await s.keep({ pending });
            return pending;
        };
        let p = await (globalThis.navigator?.locks?.request(walletKey(me), reserve) ?? reserve());
        const resign = async () => { const next = { ...p, ...(await signedPlay(me, s, p.name, pendingCalls(p), p)), before: p.before }; await s.keep({ pending: next }); return (p = next); };
        const now = s.get().session, by = signer(p);
        if (now && by && by !== now.pub)
            await resign();
        const { txHash, err, reason } = await submit(me.address, p, resign);
        if (!txHash) {
            if ((await known(me.address, p.nonce)) === true) {
                await feed.reread();
                return p;
            }
            const end = await endOf(me.address, p).catch(() => "open"), dead = reason === "session_outdated";
            if (dead && signer(p) === s.get().session?.pub)
                await s.keep({ session: undefined });
            if (end === "never")
                await s.clearPending(p.nonce);
            throw dead && end !== "never" ? fail("outdated", err, p.name) : notDone(p.name, err, end, reason);
        }
        sent(p);
        await landed(me, p.name, p.nonce, txHash).catch(async (e) => { if (undone(e))
            await s.clearPending(p.nonce); throw e; });
        return { ...p, txHash };
    }
    const ask = (contractAddress, entrypoint, ...calldata) => onChain({ contractAddress, entrypoint, calldata });
    const balanceOf = async (token, player) => u256(await ask(token, "balance_of", player));
    const holds = async (player, what) => ("token" in what ? (await balanceOf(what.token, player)) >= what.amount : BigInt((await ask(what.collection, "owner_of", ...pair(what.tokenId)))[0]) === BigInt(player));
    const nextFaucetAt = async (player) => Number((await ask(c.deployment.calls, "next_faucet_at", player))[0]);
    const ACTIONS = ["pick", "strike", "keep", "link", "migrate", "faucet", "operate"];
    const isAction = (name) => ACTIONS.includes(name);
    async function act(me, s, name, match, calls, say) {
        say(`${name}: no passkey prompt`, { action: name, stage: "sending" });
        const sent = (p) => { if (isAction(p.name))
            say(`${p.name} sent; waiting for the chain`, { action: p.name, stage: "confirming" }); };
        const v = kept[walletKey(me)];
        const play = async () => {
            const p = await relay(me, s, name, match, calls, sent);
            await s.clearPending(p.nonce);
            return p;
        };
        const pending = await (v.play ??= play().finally(feed.hold()).finally(() => { delete v.play; }));
        if (!isAction(pending.name))
            return act(me, s, name, match, calls, say);
        const asked = pending.name === name && pending.match === match && sameCalls(calls, pendingCalls(pending));
        say(`${pending.name} done${asked ? "" : `; click ${name} again`}`, { action: pending.name, stage: "done", again: asked ? undefined : name, txHash: pending.txHash });
        return asked;
    }
    async function aside(me, s, name, p, again) {
        const { txHash, err, reason, status, by } = await submit(me.address, p, again);
        if (txHash)
            return landed(me, name, p.nonce, txHash);
        if ((await known(me.address, p.nonce)) === true)
            return;
        if (reason === "session_outdated") {
            if (by === s.get().session?.pub)
                await s.keep({ session: undefined });
            throw fail("outdated", err, name);
        }
        throw Object.assign(notDone(name, err, "open", reason), { status });
    }
    async function claim(me, s, matches) {
        const league = leagueCalls(c.deployment.league), left = new Set(matches), leave = feed.hold();
        let why;
        const mine = (sent) => feed.until("/v1/picks", { player: me.address }, (picks) => { const rows = picks.filter((p) => left.has(p.matchId)); return rows.some((p) => p.claim.kind === "unclaimed" && sent.includes(p.matchId)) ? undefined : rows; }, 90);
        const send = async (ids, callOf, most = MAX_CALLS) => {
            for (ids.sort(); ids.length;) {
                const group = ids.splice(0, most), calls = group.map(callOf);
                let before = (Math.floor((await chainNow()).time / PLAY_SECONDS) + 2) * PLAY_SECONDS;
                const nonce = hash.computePoseidonHashOnElements([before, ...calls.flatMap((x) => [x.selector, ...x.calldata])]), sign = () => signed(me, s, "claim", calls, before--, nonce);
                try {
                    await aside(me, s, "claim", sign(), () => until("the claim", () => known(me.address, nonce), Boolean, 10).catch(() => { }).then(sign));
                }
                catch (e) {
                    if (e.code !== "reverted" && e.status !== 422)
                        throw e;
                    if (group.length > 1)
                        await send(group, callOf, 1);
                    else {
                        left.delete(group[0]);
                        why = e;
                    }
                }
            }
        };
        try {
            const open = (await mine([])).flatMap((p) => (p.claim.kind === "unclaimed" ? p.matchId : []));
            await send([...open], league.claim);
            const rolls = new Map((await mine(open)).flatMap(({ matchId, claim }) => (claim.kind === "rollPending" ? [[matchId, claim.entropyBlock]] : [])));
            if (rolls.size)
                await untilBlock(c.chain, Math.max(...rolls.values()) + SETTLE_BLOCKS);
            await send([...rolls.keys()], (match) => league.settleClaim(match, me.address));
            if (why)
                throw Object.assign(why, { failed: matches.filter((id) => !left.has(id)) });
        }
        finally {
            leave();
        }
    }
    const bring = (me, s, match, say) => { const leave = feed.hold(); return brought(me, s, match, say).finally(leave); };
    async function brought(me, s, match, say) {
        const { settleAhead, deliver } = gachaCalls(gacha), view = (ok) => feed.until("/v1/pool-events", { match }, (events) => { const v = poolView(events, gacha, match, me.address); return ok(v) ? v : undefined; }, 90);
        let v = await view(() => true);
        if (v.cursor < v.last) {
            say("drawing");
            v = await view((x) => x.cursor >= x.last);
        }
        while (v.kept && !v.kept.delivered) {
            say("arriving");
            await untilBlock(c.chain, v.mintsAt - 1);
            const before = v.ahead, left = before && Number(v.last - BigInt((await ask(gacha, "pool", hex(match)))[4])), calls = !before ? [deliver(match, me.address)] : left > 0 ? settleAhead(match, left) : [];
            if (calls.length)
                await aside(me, s, "prize", await signedPlay(me, s, "prize", calls));
            v = await view((x) => x.kept?.delivered === true || x.ahead < before);
        }
    }
    async function wallet() {
        try {
            const w = await api("GET", "/wallet");
            return { signedIn: true, me: w.address ? w : null };
        }
        catch (e) {
            if (e.status === 401)
                return { signedIn: false, me: null };
            throw e;
        }
    }
    return {
        read, feed, store, act, claim, bring, nextFaucetAt,
        sendCode: (email, league) => api("POST", "/auth/email-otp/send-verification-otp", { email, league }),
        signInWithCode: (email, otp) => api("POST", "/auth/sign-in/email-otp", { email, otp }),
        signOut: (everywhere = false) => api("POST", everywhere ? "/auth/revoke-sessions" : "/auth/sign-out", {}),
        async deleteAccount(me) {
            const before = me ? await inSeconds(OWNER_SECONDS) : 0, body = me ? { before, assertion: await passkey(me, { kind: "delete", before }), wallet: me } : {};
            const post = async () => {
                const { deleted, receipt } = await api("POST", "/delete", body);
                if (deleted !== true || (me ? typeof receipt !== "string" || !receipt.trim() : receipt !== null))
                    throw new Error("invalid deletion receipt");
                return receipt;
            };
            const answer = await post().catch(async (e) => { if (e.status < 500 || (!me && (await wallet()).signedIn))
                throw e; return me ? until("the deletion", () => post().catch((x) => { if (x.status < 500)
                return x; throw x; }), () => true, 30) : null; });
            if (answer instanceof Error)
                throw answer;
            if (me)
                for (const k of [walletKey(me), claimsKey(me.address), ...(await c.storage.keys(sendsOf(me)))])
                    await c.storage.remove(k);
            return answer;
        },
        async signInWithController(controller) {
            const { challenge } = await api("POST", "/auth/controller/challenge", {});
            await api("POST", "/auth/controller/sign-in", { controller: controller.address, challenge, signature: await controller.signMessage(signInTypedData(chainId, c.origin, controller.address, challenge)) });
        },
        providers: async () => (await api("GET", "/providers")).providers,
        proof: async () => (await api("POST", "/proof", {})).token,
        socialSignInUrl: async (provider, back) => (await api("POST", "/auth/sign-in/social", { provider, callbackURL: back, errorCallbackURL: back })).url,
        wallet,
        createPasskey: async () => api("POST", "/passkey/register/finish", await created(false)),
        async openSession(me, s) {
            await checkWallet(me);
            const { priv, play } = await newSession(SESSION_SECONDS, sessionFor);
            await keepSession(me, s, priv, play, await ownerSignature(me, play));
        },
        async signLink(me, s, controller) {
            if (!live(s.get().session))
                throw fail("outdated", "unlock play first; nothing was signed");
            await checkWallet(me);
            if (me.deployKeyX !== me.publicKeyX && (await eventKeys(c.chain, me.address, [[GUARDIAN_DROPPED]], c.deployment.guardianFromBlock)).length)
                throw wrongWallet();
            if (["waiting", "ready"].includes((await recovery(me.address)).status))
                throw fail("recovering", "this wallet is being recovered; nothing was signed");
            return controller.signMessage(linkTypedData(c.deployment, controller.address, me.address));
        },
        async revokeSession(me, s) {
            const { sessionHash } = s.get().session, revoked = async () => BigInt((await onChain({ contractAddress: me.address, entrypoint: "is_session_revoked", calldata: [sessionHash] }))[0]) === 1n;
            if (!(await revoked().catch(() => false)))
                await shown("the pause", api("POST", "/execute", (await byOwner(me, walletCall(me.address, "revoke_session", [sessionHash]))).body), revoked);
            await s.keep({ session: undefined });
        },
        checkAddress, openSends, send, checkSend,
        async openAsk(code, signs) {
            const o = await api("POST", "/app/open", { code });
            if (hashOf(o.wallet, o.ask) !== signs)
                throw fail("swapped", "the service shows another question than the app asked; nothing was signed");
            return o;
        },
        move: async () => { await inTab(c.open, null, { kind: "move" }); },
        async signInToMove(code, o) {
            const { priv, play } = await newSession(MOVE_SECONDS, "player"), proof = (await here(c.passkey, o.wallet, play, o)), key = ec.starkCurve.sign(moveHash(chainId, o.wallet, digestOf(code)), priv);
            const { back } = await api("POST", "/auth/app/sign-in", { code, proof, sessionPub: play.sessionPub, expiresAt: play.expiresAt, keySignature: { r: hex(key.r), s: hex(key.s) } }), { me } = await wallet();
            if (!me || BigInt(me.address) !== BigInt(o.wallet))
                throw wrongWallet();
            await checkWallet(me);
            await keepSession(me, await store(me), priv, play, signatureOf(me, play, proof));
            return back;
        },
        async answerAsk(code, o) { return (await api("POST", "/app/answer", { code, answer: o.ask.kind === "move" ? null : await here(c.passkey, o.wallet, o.ask, o) })).back; },
        async beginRecovery() { await mined((await api("POST", "/recovery/begin", await created(true))).txHash); },
        recovery,
        async cancelRecovery(address, readyAt) {
            const before = await inSeconds(OWNER_SECONDS), call = walletCall(address, "cancel_escape"), { nonce } = ownerExecution(call, before), { me } = await wallet(), assertion = await passkey(BigInt(me?.address ?? 0) === BigInt(address) ? me : { address, credentialId: null }, { kind: "call", call, before, nonce });
            await shown("the cancel", api("POST", "/recovery/cancel", { address, readyAt, nonce, before, assertion }), async () => (await known(address, nonce)) === true && (await recovery(address)).readyAt !== readyAt);
        },
        async finishRecovery() {
            const { txHash } = await api("POST", "/recovery/finish", {});
            if (txHash)
                await mined(txHash);
        },
    };
}
