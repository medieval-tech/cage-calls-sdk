import { VERSION_HEADER, ingestRequest } from "../../indexer/api.js";
export class ReadError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
export const answers = (base, fetcher) => async (path, query) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
        if (value !== undefined)
            params.set(key, String(value));
    const search = params.size ? `?${params}` : "";
    const res = await fetcher(`${base.replace(/\/$/, "")}${path}${search}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok)
        throw new ReadError(res.status, `${path} answered ${res.status}`);
    return { data: await res.json(), version: Number(res.headers.get(VERSION_HEADER)) };
};
export function readClient(base, fetcher = (...a) => fetch(...a)) {
    const answer = answers(base, fetcher);
    return (path, query) => answer(path, query).then(({ data }) => data);
}
export const ingester = (url, log, secret, fetcher = fetch) => async (txHash) => {
    try {
        const [to, init] = ingestRequest(url, txHash, secret), res = await fetcher(to, { ...init, signal: AbortSignal.timeout(25_000) });
        if (!res.ok)
            log(`ingest ${txHash} refused: status ${res.status}`);
    }
    catch (e) {
        log(`ingest ${txHash} failed: ${String(e?.name ?? "error")}`);
    }
};
