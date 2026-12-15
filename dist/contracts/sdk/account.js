import { ec, hash, num } from "starknet";
import { MOVE_SECONDS, digestOf, moveHash, signingHash } from "./ask.js";
import { gachaCalls } from "./calls.js";
import { OWNER_SECONDS, buildMessage, executionHash, executionMessage, executionOf, ownerExecution, sameCalls, walletCall } from "./execution.js";
import { hex, limbs, u256 } from "./league.js";
import { eventKeys, linkTypedData, moved, signInTypedData } from "./migration.js";
import { SERVICE_CHALLENGE, challengeOf, walletAddress, webauthnOwnerSignature } from "./passkey.js";
import { readClient } from "./read.js";
import { SETTLE_BLOCKS, applyEvents, createReplay, decodeEvent, lineOf, remainingOf, sealedHash } from "./replay.js";
import { fullAddress, parseAddress, sendCall } from "./send.js";
import { SESSION_SECONDS, keyGuid, passkeyGuid, sessionMessage, sessionOf } from "./session.js";
const ESCAPE_STATUSES = ["none", "waiting", "ready", "expired"];
export const escapeOf = (felts) => { const status = felts ? ESCAPE_STATUSES[Number(BigInt(felts.at(-1)))] : "none"; return { status, readyAt: status === "none" ? null : Number(BigInt(felts[0])) }; };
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
const hexOf = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const bytesOf = (h) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
const serviceChallenge = (h) => { if (!SERVICE_CHALLENGE.test(h))
    throw fail("swapped", "the service asked the passkey to sign something other than its own challenge; nothing was signed"); return bytesOf(h); };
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
    const { chainId, gacha } = c.deployment, SETTLE = BigInt(hash.getSelectorFromName("settle"));
    const here = async (p, wallet, ask, known) => {
        const prove = async (challenge, id) => {
            const a = await p.get({ challenge, rpId: c.rpId, ...(id ? { credentialId: bytesOf(id) } : {}) });
            return { credentialId: hexOf(a.credentialId), authenticatorData: hexOf(a.authenticatorData), clientDataJSON: hexOf(a.clientDataJSON), signature: hexOf(a.signature) };
        };
        if (ask.kind !== "create")
            return prove(challengeOf(signingHash(chainId, c.deployment, wallet, ask)), known?.credentialId);
        const challenge = known ? known.challenge : (await api("POST", "/passkey/register/begin", {})).challenge, signed = serviceChallenge(challenge);
        const r = await p.create({ challenge: signed, rpId: c.rpId }), made = { challenge, attestationObject: hexOf(r.attestationObject), createClientDataJSON: hexOf(r.clientDataJSON) };
        return ask.recover ? { ...made, proof: await prove(signed) } : made;
    };
    const inTab = async (open, wallet, ask) => {
        if (!open)
            throw new Error("accountClient was given no open, so it cannot open the site in a browser tab");
        const secret = hexOf(ec.starkCurve.utils.randomPrivateKey()), { code } = await api("POST", "/app/ask", { ask, lock: digestOf(secret) });
        const signs = ask.kind === "create" || ask.kind === "move" ? "" : `&signs=${signingHash(chainId, c.deployment, wallet, ask)}`, once = /[?&]r=([0-9a-f]{64})$/.exec((await open(`${c.origin}/#/app?code=${code}${signs}`)) ?? "")?.[1];
        if (!once)
            throw fail("not_back", ask.kind === "move" ? "the move did not come back to the app; read the Controller's link to see what moved" : "the passkey step did not come back to the app; nothing was sent");
        return ask.kind === "move" ? null : (await api("POST", "/app/take", { code, secret, once })).answer;
    };
    const passkey = (wallet, ask) => (c.passkey === "tab" ? inTab(c.open, wallet, ask) : here(c.passkey, wallet, ask));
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
        const guids = (entrypoint, atBirth) => c.chain.callContract({ contractAddress: me.address, entrypoint, calldata: [] }).then((r) => r.slice(1).map(BigInt).join(), (e) => { if (notOnChain(e))
            return String(atBirth); throw e; });
        const [owners, guardians] = await Promise.all([guids("get_owners_guids", passkeyGuid(passkeyOf(me.deployKeyX))), guids("get_guardians_guids", keyGuid(guardian))]);
        if (guardians !== String(keyGuid(guardian)))
            throw wrongWallet();
        if (owners !== String(passkeyGuid(ownerOf(me))))
            throw fail("other_passkey", "this wallet now belongs to another passkey; nothing was signed");
    }
    const signatureOf = (me, ask, a) => webauthnOwnerSignature(ownerOf(me), signingHash(chainId, c.deployment, me.address, ask), { authenticatorData: bytesOf(a.authenticatorData), clientDataJSON: bytesOf(a.clientDataJSON), signature: bytesOf(a.signature) }).map((x) => `0x${x.toString(16)}`);
    const ownerSignature = async (me, ask) => signatureOf(me, ask, await passkey(me.address, ask));
    const newSession = async (secs) => { const priv = `0x${hexOf(ec.starkCurve.utils.randomPrivateKey())}`, pub = ec.starkCurve.getStarkKey(priv); return { priv, play: { kind: "play", sessionPub: pub, expiresAt: await inSeconds(secs) } }; };
    const keepSession = (me, s, priv, play, ownerSessionSignature) => s.keep({ owner: me.publicKeyX, session: { priv, pub: play.sessionPub, expiresAt: play.expiresAt, sessionHash: sessionOf(chainId, me.address, c.deployment, play.expiresAt, play.sessionPub).hash, cacheOwnerGuid: num.toHex(passkeyGuid(ownerOf(me))), ownerSessionSignature } });
    const mined = async (txHash) => {
        const receipt = await until("the transaction", () => c.chain.getTransactionReceipt(txHash), (r) => sealedHash(r) !== null, 120);
        if (receipt.execution_status !== "SUCCEEDED")
            throw fail("reverted", `the transaction reverted: ${receipt.revert_reason ?? txHash}`);
        return receipt;
    };
    const recovery = async (address) => escapeOf(await c.chain.callContract({ contractAddress: address, entrypoint: "get_escape_and_status", calldata: [] }).catch((e) => { if (notOnChain(e))
        return null; throw e; }));
    const executionFor = (calls, typedData) => {
        const inPools = calls.filter((x) => BigInt(x.to) === BigInt(gacha) && BigInt(x.selector) !== SETTLE), settles = inPools.map((x) => ({ ...x, selector: num.toHex(SETTLE) }));
        try {
            const e = executionOf(typedData, chainId);
            return sameCalls(e.calls.filter((x) => !settles.some((y) => sameCalls([x], [y]))), calls) ? e : null;
        }
        catch {
            return null;
        }
    };
    const inSeconds = async (secs) => Number((await latest()).timestamp) + secs;
    const known = (address, nonce, block) => c.chain.callContract({ contractAddress: address, entrypoint: "is_valid_outside_execution_nonce", calldata: [nonce] }, block).then((r) => BigInt(r[0]) === 0n, (e) => (notOnChain(e) ? false : null));
    const byOwner = async (me, call) => {
        const { block_number: from, timestamp } = await latest(), before = Number(timestamp) + OWNER_SECONDS, e = ownerExecution(call, before), hash = executionHash(chainId, me.address, e);
        return { hash, from, nonce: e.nonce, before, body: { typedData: executionMessage(chainId, e), ownerSignature: await ownerSignature(me, { kind: "call", call, before, nonce: e.nonce }) } };
    };
    const latest = async () => c.chain.getBlock(await c.chain.getBlockNumber());
    const endOf = async (address, p) => {
        const block = await latest(), over = Number(block.timestamp) > p.before;
        if ("from" in p)
            return (await eventKeys(c.chain, address, [[EXECUTED], [p.hash]], p.from, { block_hash: block.block_hash })).length ? "ran" : over ? "never" : "open";
        return over && (await known(address, p.nonce, block.block_number)) === false ? "never" : "open";
    };
    const notDone = (name, err, end, reason) => Object.assign(end === "never" ? fail("expired", `${name} expired unsent; nothing was spent (${err})`, name) : fail("unsent", `${name} is not confirmed (${err || "not on chain yet"}); tap again to resend the same signed one`, name), { reason });
    const submit = async (address, p, again) => {
        let err = "", reason;
        for (let i = 0; i < 4; i++) {
            try {
                return { txHash: (await api("POST", "/execute", p.body)).txHash, err };
            }
            catch (e) {
                err = e.message;
                reason = e.error;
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
        return { err, reason };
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
        if (address === num.toHex(BigInt(me.address)))
            throw fail("own_wallet", "this is your own wallet");
        const says = BigInt(address) === 0n ? "other" : await c.chain.callContract({ contractAddress: address, entrypoint: "supports_interface", calldata: [SRC6] }).then((r) => (BigInt(r[0]) === 1n ? "wallet" : "other"), (e) => { if (notOnChain(e))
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
    const walletKey = (me) => num.toHex(BigInt(me.address));
    async function store(me) {
        const key = `cagecalls:${walletKey(me)}`;
        const onDevice = async () => { const text = await c.storage.get(key); try {
            return JSON.parse(text ?? "{}");
        }
        catch {
            return {};
        } };
        let saved = await onDevice().catch(() => ({}));
        const mine = () => saved.owner === me.publicKeyX;
        return {
            mine,
            get: () => (mine() ? saved : { ...saved, session: undefined }),
            keep: (patch) => stored(async () => { const next = { ...(await onDevice()), ...patch }; await c.storage.set(key, JSON.stringify(next)); saved = next; }),
            clearPending: async (nonce) => {
                const now = await onDevice().catch(() => ({})), without = (x) => (x.pending?.nonce === nonce ? { ...x, pending: undefined } : x);
                saved = without(saved);
                if (without(now) !== now)
                    await c.storage.set(key, JSON.stringify(without(now))).catch(() => { });
            },
        };
    }
    const sendsOf = (me) => `cagecalls-send:${walletKey(me)}:`;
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
    async function signedPlay(me, s, name, calls, again) {
        const session = s.get().session;
        if (!session)
            throw fail("outdated", "unlock play first; nothing was signed", name);
        const terms = { expiresAt: session.expiresAt, sessionPub: session.pub, cacheOwnerGuid: session.cacheOwnerGuid, ownerSessionSignature: session.ownerSessionSignature };
        const signed = (h) => { const sig = ec.starkCurve.sign(h, session.priv); return { ...terms, sig: { r: num.toHex(sig.r), s: num.toHex(sig.s) } }; };
        const built = await api("POST", "/build", { calls, session: signed(buildMessage(session.sessionHash)) }).catch(async (e) => {
            if (e.error !== "session_outdated")
                throw e;
            await s.keep({ session: undefined });
            throw fail("outdated", e.message, name);
        });
        if (again)
            Object.assign(built.typedData.message, { Nonce: again.nonce, "Execute Before": num.toHex(Math.min(Number(built.typedData.message["Execute Before"]), Number(executionOf(again.body.typedData, chainId).executeBefore) - 1)) });
        const e = executionFor(calls, built.typedData);
        if (!e)
            throw fail("swapped", `the service built something other than the ${name} asked for; nothing was signed`, name);
        return { nonce: e.nonce, before: Number(e.executeBefore), body: { typedData: built.typedData, session: signed(sessionMessage(executionHash(chainId, me.address, e), session.sessionHash, BigInt(session.cacheOwnerGuid))) } };
    }
    async function relay(me, s, name, match, calls, baseline) {
        if (!s.get().pending) {
            const base = await baseline();
            await s.keep({ pending: { name, match, baseline: base, ...(await signedPlay(me, s, name, calls)) } });
        }
        const resign = async () => { const was = s.get().pending, calls = executionOf(was.body.typedData, chainId).calls.filter((x) => !(BigInt(x.to) === BigInt(gacha) && BigInt(x.selector) === SETTLE)), next = { ...was, ...(await signedPlay(me, s, was.name, calls, was)), before: was.before }; await s.keep({ pending: next }); return next; };
        const { txHash, err } = await submit(me.address, s.get().pending, resign), p = s.get().pending;
        if (!txHash) {
            if ((await known(me.address, p.nonce)) === true)
                return { pending: p, receipt: null };
            const end = await endOf(me.address, p).catch(() => "open");
            if (end === "never")
                await s.clearPending(p.nonce);
            throw notDone(p.name, err, end);
        }
        const receipt = await mined(txHash).catch(async (e) => {
            if (e.code === "reverted" && (await known(me.address, p.nonce)) === true)
                return null;
            if (e.code === "reverted")
                await s.clearPending(p.nonce);
            throw Object.assign(e, { action: p.name });
        });
        return { pending: p, receipt };
    }
    const fromReceipts = new Map(), sealed = new Map();
    const remember = (receipt) => fromReceipts.set(receipt.transaction_hash, receipt.events.map((e) => ({ ...e, block_number: receipt.block_number ?? 0, block_hash: receipt.block_hash ?? "", transaction_hash: receipt.transaction_hash })));
    const blockHash = async (block) => {
        if (!sealed.has(block)) {
            const h = sealedHash(await bounded(c.chain.getBlock(block), 15).catch(() => null));
            if (h)
                sealed.set(block, h);
        }
        return sealed.get(block);
    };
    async function poolView(match, player) {
        const indexed = await read("/v1/pool-events", { match });
        const indexedTx = new Set(indexed.map((e) => BigInt(e.transaction_hash)));
        const pending = [...fromReceipts.values()].flat().filter((e) => !indexedTx.has(BigInt(e.transaction_hash)));
        const events = [...indexed, ...pending].map((e) => decodeEvent(e, gacha)).filter((e) => e !== null && e.pool === BigInt(match));
        const hashes = new Map();
        for (const e of events)
            if (e.type === "ActionQueued" && e.kind === "strike" && !hashes.has(e.block)) {
                const h = await blockHash(e.block);
                if (h)
                    hashes.set(e.block, h);
            }
        const state = applyEvents(createReplay(BigInt(match)), events, hashes), me = BigInt(player);
        const mine = state.actions.filter((a) => BigInt(a.player) === me), p = state.players.get(hex(me)), last = mine.at(-1)?.id ?? 0n;
        const ahead = state.actions.filter((a) => a.id > state.settled && a.id <= last), mintsAt = Math.max(0, ...ahead.map((a) => (a.kind === "strike" ? a.block + SETTLE_BLOCKS : 0)));
        const at = (entry) => { const line = lineOf(state.prizes, entry); return { entry, line, prize: state.prizes[line] }; };
        return { tickets: p?.tickets ?? 0, remaining: remainingOf(state), escrow: p?.escrow ? at(p.escrow) : null, kept: p?.kept ? { ...at(p.kept), delivered: p.delivered, tokenId: p.tokenId } : null, count: mine.length, last, cursor: state.cursor, ahead: ahead.length, mintsAt };
    }
    const myMigration = (player) => read("/v1/migration", { new: player });
    const myPick = async (match, player) => (await read("/v1/picks", { match, player }))[0] ?? null;
    const ask = (contractAddress, entrypoint, ...calldata) => c.chain.callContract({ contractAddress, entrypoint, calldata });
    const balanceOf = async (token, player) => u256(await ask(token, "balance_of", player));
    const holds = async (player, what) => ("token" in what ? (await balanceOf(what.token, player)) >= what.amount : BigInt((await ask(what.collection, "owner_of", ...limbs(what.tokenId).map(num.toHex)))[0]) === BigInt(player));
    const nextFaucetAt = async (player) => Number(BigInt((await ask(c.deployment.calls, "next_faucet_at", player))[0]));
    const effect = (what, read, ok, from) => ({
        baseline: async (match, player) => (from ? String(from(await read(match, player))) : ""),
        done: (match, player, baseline) => until(what, () => read(match, player), (now) => ok(now, BigInt(baseline))),
    });
    const action = effect("the action", poolView, (v, n) => v.count > n && v.cursor >= v.last, (v) => v.count), mine = (_m, player) => myMigration(player);
    const effects = {
        pick: effect("the pick", myPick, (p) => p !== null),
        claim: effect("the claim", myPick, (p) => p !== null && p.claim.kind !== "unclaimed"),
        settleClaim: effect("the tickets", myPick, (p) => p?.claim.kind === "settled"),
        strike: action,
        keep: action,
        link: effect("the link", mine, (m) => m !== null),
        migrate: effect("the move", mine, (m, n) => moved(m) > n, moved),
        faucet: effect("the faucet's tokens", (_m, player) => balanceOf(c.deployment.calls, player), (b, n) => b > n, (b) => b),
    };
    async function act(me, s, name, match, calls, say) {
        say(`${name}: no passkey prompt`, { action: name, stage: "sending" });
        const { pending, receipt } = await relay(me, s, name, match, calls, () => effects[name].baseline(match, me.address));
        if (receipt)
            remember(receipt);
        if (!(pending.name in effects)) {
            await s.clearPending(pending.nonce);
            return act(me, s, name, match, calls, say);
        }
        say(`${pending.name} confirmed; reading the chain`, { action: pending.name, stage: "confirming" });
        await effects[pending.name].done(pending.match, me.address, pending.baseline);
        await s.clearPending(pending.nonce);
        const asked = pending.name === name && pending.match === match;
        say(`${pending.name} done${asked ? "" : `; click ${name} again`}`, { action: pending.name, stage: "done", again: asked ? undefined : name });
        return asked;
    }
    async function bring(me, s, match, say) {
        const view = () => poolView(match, me.address), { settleAhead, deliver } = gachaCalls(gacha);
        let v = await view();
        if (v.cursor < v.last) {
            say("drawing");
            v = await until("the draw", view, (x) => x.cursor >= x.last);
        }
        while (v.kept && !v.kept.delivered) {
            say("arriving");
            await untilBlock(c.chain, v.mintsAt - 1);
            const before = v.ahead, left = Number(v.last - BigInt((await ask(gacha, "pool", hex(BigInt(match))))[4])), calls = !before ? [deliver(match, me.address)] : left > 0 ? settleAhead(match, left) : [];
            if (calls.length) {
                const p = await signedPlay(me, s, "prize", calls), { txHash, err } = await submit(me.address, p);
                if (txHash)
                    remember(await mined(txHash));
                else if ((await known(me.address, p.nonce)) !== true)
                    throw notDone("prize", err, "open");
            }
            v = await until("the prize", view, (x) => x.kept?.delivered === true || x.ahead < before);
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
        read, store, act, bring, poolView, myPick, balanceOf, nextFaucetAt,
        sendCode: (email, league) => api("POST", "/auth/email-otp/send-verification-otp", { email, league }),
        signInWithCode: (email, otp) => api("POST", "/auth/sign-in/email-otp", { email, otp }),
        signOut: () => api("POST", "/auth/sign-out", {}),
        async signInWithController(controller) {
            const { challenge } = await api("POST", "/auth/controller/challenge", {});
            await api("POST", "/auth/controller/sign-in", { controller: controller.address, challenge, signature: await controller.signMessage(signInTypedData(chainId, c.origin, controller.address, challenge)) });
        },
        providers: async () => (await api("GET", "/providers")).providers,
        socialSignInUrl: async (provider, back) => (await api("POST", "/auth/sign-in/social", { provider, callbackURL: back, errorCallbackURL: back })).url,
        wallet,
        createPasskey: async () => api("POST", "/passkey/register/finish", await created(false)),
        async openSession(me, s) {
            await checkWallet(me);
            const { priv, play } = await newSession(SESSION_SECONDS);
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
            const { sessionHash } = s.get().session, revoked = async () => BigInt((await c.chain.callContract({ contractAddress: me.address, entrypoint: "is_session_revoked", calldata: [sessionHash] }))[0]) === 1n;
            if (!(await revoked().catch(() => false)))
                await shown("the pause", api("POST", "/execute", (await byOwner(me, walletCall(me.address, "revoke_session", [sessionHash]))).body), revoked);
            await s.keep({ session: undefined });
        },
        checkAddress, openSends, send, checkSend,
        async openAsk(code, signs) {
            const o = await api("POST", "/app/open", { code });
            if ((o.ask.kind === "create" || o.ask.kind === "move" ? null : signingHash(chainId, c.deployment, o.wallet, o.ask)) !== signs)
                throw fail("swapped", "the service shows another question than the app asked; nothing was signed");
            return o;
        },
        move: async () => { await inTab(c.open, null, { kind: "move" }); },
        async signInToMove(code, o) {
            const { priv, play } = await newSession(MOVE_SECONDS), proof = (await here(c.passkey, o.wallet, play, o)), key = ec.starkCurve.sign(moveHash(chainId, o.wallet, digestOf(code)), priv);
            const { back } = await api("POST", "/auth/app/sign-in", { code, proof, sessionPub: play.sessionPub, expiresAt: play.expiresAt, keySignature: { r: num.toHex(key.r), s: num.toHex(key.s) } }), { me } = await wallet();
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
            const before = await inSeconds(OWNER_SECONDS), call = walletCall(address, "cancel_escape"), { nonce } = ownerExecution(call, before), assertion = await passkey(address, { kind: "call", call, before, nonce });
            await shown("the cancel", api("POST", "/recovery/cancel", { address, readyAt, nonce, before, assertion }), async () => (await known(address, nonce)) === true && (await recovery(address)).readyAt !== readyAt);
        },
        async finishRecovery() {
            const { txHash } = await api("POST", "/recovery/finish", {});
            if (txHash)
                await mined(txHash);
        },
    };
}
