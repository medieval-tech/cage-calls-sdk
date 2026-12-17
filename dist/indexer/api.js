export const matchId = (id) => `${BigInt(id)}`;
export const INGEST_PATH = "/v1/ingest", STREAM_PATH = "/v1/stream", PUSH_PATH = "/v1/push";
export const READ_CACHE_SECONDS = 1, VERSION_HEADER = "x-version", PING = "ping";
export const ingestRequest = (readApi, acceptedTx, secret) => [`${readApi}${INGEST_PATH}?tx=${acceptedTx}`, { method: "POST", ...(secret && { headers: { authorization: `Bearer ${secret}` } }) }];
