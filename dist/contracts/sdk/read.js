import { ingestRequest } from "../../indexer/api.js";
export class ReadError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
export function readClient(base, fetcher = (...a) => fetch(...a)) {
    return async function read(path, query) {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(query))
            if (value !== undefined)
                params.set(key, Array.isArray(value) ? value.join(",") : String(value));
        const search = params.size ? `?${params}` : "";
        const res = await fetcher(`${base.replace(/\/$/, "")}${path}${search}`, { headers: { accept: "application/json" } });
        if (!res.ok)
            throw new ReadError(res.status, `${path} answered ${res.status}`);
        return res.json();
    };
}
const UNSEEN_TRIES = 4;
export const ingester = (url, log, fetcher = fetch, wait = (ms) => new Promise((r) => setTimeout(r, ms))) => async (txHash) => {
    const signal = AbortSignal.timeout(25_000);
    try {
        for (let attempt = 1;; attempt++) {
            const [to, init] = ingestRequest(url, txHash), res = await fetcher(to, { ...init, signal });
            if (res.status === 404 && attempt < UNSEEN_TRIES) {
                await wait(2000 * attempt);
                continue;
            }
            if (!res.ok)
                log(`ingest ${txHash} refused: status ${res.status}`);
            return;
        }
    }
    catch (e) {
        log(`ingest ${txHash} failed: ${String(e?.name ?? "error")}`);
    }
};
