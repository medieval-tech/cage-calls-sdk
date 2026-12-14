export const matchId = (id) => `${BigInt(id)}`;
export const INGEST_PATH = "/v1/ingest";
export const ingestRequest = (readApi, acceptedTx) => [`${readApi}${INGEST_PATH}?tx=${acceptedTx}`, { method: "POST" }];
