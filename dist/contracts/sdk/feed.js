import { PING, READ_CACHE_SECONDS, STREAM_PATH } from "../../indexer/api.js";
import { answers } from "./read.js";
const RECENT = 200, BEAT = 30_000, PONG = 5_000, SILENCE = 3_000, DERIVED = "/v1/analytics", DERIVED_EVERY = 60_000;
const FIELD = { match: "matchId", league: "leagueId" };
const ORDER = { "/v1/pool-events": ["block_number", "transaction_index"], "/v1/nfts": ["contract", "tokenId"] };
const plain = (query) => Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined).map(([k, v]) => [k, /^0x/i.test(String(v)) ? `0x${BigInt(String(v)).toString(16)}` : String(v)]));
const has = (x, wanted) => Object.entries(wanted).every(([k, v]) => String(x[k]) === String(v));
export function applied(query, data, { route, of, key, rows }) {
    if (!has(query, of))
        return data;
    const fits = (row) => Object.entries(query).every(([k, v]) => k in of || !((FIELD[k] ?? k) in row) || String(row[FIELD[k] ?? k]) === v);
    const order = (a, b) => (ORDER[route] ?? []).reduce((d, k) => d || Number(BigInt(a[k]) > BigInt(b[k])) - Number(BigInt(a[k]) < BigInt(b[k])), 0);
    const put = (items) => {
        const at = items.findIndex((x) => has(x, key)), kept = items.filter((x) => !has(x, key)), come = rows.filter(fits);
        if (at < 0 && !come.length)
            return items;
        return (at < 0 ? [...items, ...come] : [...kept.slice(0, at), ...come, ...kept.slice(at)]).sort(order);
    };
    if (Array.isArray(data))
        return put(data);
    if (!data || !("items" in data))
        return rows[0] ?? null;
    const items = put(data.items);
    return items === data.items ? data : { ...data, items };
}
export function readFeed(base, fetcher) {
    const ask = answers(base, fetcher), entries = new Map(), told = new Set(), recent = [];
    let generation = 0, ws, up = false, holders = 0, failures = 0, retry, beats, silent;
    const last = () => recent.at(-1)?.version ?? 0;
    const tell = (e) => [...e.listeners].forEach((l) => l());
    const cancel = (e) => { clearTimeout(e.due); e.due = undefined; };
    const again = (e, ms) => { e.due ??= setTimeout(() => { e.due = undefined; if (e.listeners.size)
        void load(e);
    else if (entries.get(keyOf(e.path, e.query)) === e)
        entries.delete(keyOf(e.path, e.query)); }, ms); };
    const take = (e, m) => {
        if (!e.version || m.version <= e.version)
            return "same";
        if (e.path === DERIVED) {
            if (m.changes.length || m.after > e.version)
                again(e, DERIVED_EVERY);
            e.version = m.version;
            return "same";
        }
        if (m.after > e.version)
            return "missed";
        const was = e.shown.data;
        let data = was;
        for (const c of m.changes)
            if (c.route === e.path)
                data = applied(e.query, data, c);
        e.version = m.version;
        if (data === was)
            return "same";
        e.shown = { data };
        return "changed";
    };
    const answer = async (path, query) => {
        if (path !== "/v1/nfts")
            return ask(path, query);
        const first = await ask(path, query);
        while (first.data.next) {
            const { data, version } = await ask(path, { ...query, after: first.data.next });
            first.data = { items: [...first.data.items, ...data.items], next: data.next };
            first.version = Math.min(first.version, version);
        }
        return first;
    };
    const load = (e) => e.reading ??= read(e);
    const read = (e, series = generation) => answer(e.path, e.query).then(({ data, version }) => {
        if (series !== generation)
            return;
        e.fails = 0;
        if (version >= e.version || e.path === DERIVED) {
            e.shown = { data };
            e.version = version;
        }
        else
            e.shown = { data: e.shown.data };
        if (recent.some((m) => take(e, m) === "missed"))
            again(e, READ_CACHE_SECONDS * 1000);
        tell(e);
    }, (error) => {
        if (series !== generation)
            return;
        if (e.fails++) {
            e.shown = { data: e.shown.data, error };
            tell(e);
        }
        again(e, Math.min(30_000, 1_000 * 2 ** (e.fails - 1)));
    }).finally(() => { if (series === generation)
        e.reading = undefined; });
    const heard = (m) => {
        if (m.version < last()) {
            generation++;
            recent.length = 0;
            for (const e of entries.values()) {
                e.version = 0;
                e.reading = undefined;
                cancel(e);
                again(e, Math.random() * 1000);
            }
        }
        recent.push(m);
        if (recent.length > RECENT)
            recent.shift();
        for (const e of entries.values()) {
            const end = take(e, m);
            if (end === "changed")
                tell(e);
            if (end === "missed")
                again(e, Math.random() * 1000);
        }
        [...told].forEach((l) => l());
    };
    const drop = (s, wait) => {
        if (ws !== s)
            return;
        ws = undefined;
        up = false;
        clearInterval(beats);
        clearTimeout(silent);
        s.close();
        [...told].forEach((l) => l());
        if (holders)
            retry = setTimeout(connect, wait);
    };
    const beat = (s) => { s.send(PING); clearTimeout(silent); silent = setTimeout(() => drop(s, 0), PONG); };
    const connect = () => {
        const url = new URL(base.replace(/\/$/, "") + STREAM_PATH, globalThis.location?.href);
        url.protocol = url.protocol.replace(/^http/, "ws");
        const s = ws = new WebSocket(url.href);
        s.onopen = () => { up = true; beats = setInterval(() => beat(s), BEAT); };
        s.onmessage = (e) => {
            if (ws !== s)
                return;
            clearTimeout(silent);
            failures = 0;
            if (e.data !== PING)
                heard(JSON.parse(String(e.data)));
        };
        s.onclose = () => {
            if (failures)
                for (const e of entries.values())
                    again(e, 0);
            drop(s, Math.random() * Math.min(30_000, 5_000 * 2 ** failures++));
        };
    };
    const hold = () => {
        if (!holders++)
            connect();
        let held = true;
        return () => {
            if (!held)
                return;
            held = false;
            if (--holders)
                return;
            clearTimeout(retry);
            if (ws)
                drop(ws, 0);
            entries.forEach(cancel);
            entries.clear();
        };
    };
    const keyOf = (path, query) => path + JSON.stringify(query);
    const entryOf = (path, asked) => {
        const query = plain(asked), key = keyOf(path, query), found = entries.get(key);
        if (found)
            return found;
        const made = { path, query, version: 0, shown: {}, listeners: new Set(), fails: 0 };
        entries.set(key, made);
        return made;
    };
    const NOTHING = {};
    const feed = {
        hold,
        get: (path, query) => entries.get(keyOf(path, plain(query)))?.shown ?? NOTHING,
        subscribe(path, query, listener) {
            const leave = hold(), e = entryOf(path, query);
            e.listeners.add(listener);
            if (!e.version && !e.due)
                void load(e);
            return () => { e.listeners.delete(listener); leave(); };
        },
        async reread(path, query) { await Promise.all([...entries.values()].filter((e) => e.listeners.size && (!path || e === entryOf(path, query))).map((e) => { cancel(e); return load(e); })); },
        until: (path, query, read, seconds) => new Promise((yes, no) => {
            let leave, over = false;
            const end = (f) => { if (over)
                return; over = true; clearTimeout(timer); told.delete(look); queueMicrotask(() => leave()); f(); };
            const look = () => {
                const e = entryOf(path, query);
                if (over || e.shown.data === undefined || e.version < last())
                    return;
                try {
                    const v = read(e.shown.data);
                    if (v !== undefined)
                        end(() => yes(v));
                }
                catch (error) {
                    end(() => no(error));
                }
            };
            const timer = setTimeout(() => end(() => no(feed.get(path, query).error ?? Object.assign(new Error(`${path} did not show it within ${seconds} s`), { code: "timeout" }))), seconds * 1000);
            told.add(look);
            leave = feed.subscribe(path, query, look);
            look();
        }),
        ran: (hash) => new Promise((yes) => {
            const leave = hold(), timer = setTimeout(() => end(null), SILENCE);
            const end = (v) => { clearTimeout(timer); told.delete(look); leave(); yes(v); };
            const look = () => {
                for (const m of recent)
                    for (const tx of m.txs)
                        if (BigInt(tx.hash) === BigInt(hash))
                            return end(tx);
                if (!ws)
                    end(null);
            };
            told.add(look);
            look();
        }),
        wake() { if (!holders)
            return; if (ws && up)
            beat(ws);
        else if (!ws) {
            clearTimeout(retry);
            connect();
        } },
    };
    return feed;
}
