# @medievaltech/cage-calls-sdk

The one client for CageCalls: the account (sign-in, passkey, play session, relay), the transaction builders for the League, Gacha and RelicNFT, the read API client, and the migration from the old Controller account. The CageCalls web app is built on it; a mobile app and an operator's portal make the same calls.

```sh
npm install @medievaltech/cage-calls-sdk@next
```

`1.0.0-next` is for the new contracts, on Sepolia today. `latest` (0.5.0) is for the old contracts, which mainnet still runs; 1.0.0 comes when mainnet moves. ES modules only, types included; with TypeScript set `skipLibCheck` (the types of `starknet` 10.8.0 need it). MIT licence.

`SEPOLIA` holds the network's addresses; there is no mainnet entry until the new contracts are there.

```ts
const { league: LEAGUE, gacha: GACHA, relic: RELIC, calls: TOKEN } = SEPOLIA;
```

Sections 1 to 7 are the player's app, section 8 the operator's. Every TypeScript block is copied from a test that runs it against a fake service, chain and passkey.

## 1. Create the client

The app supplies three things the SDK cannot do itself: the passkey ceremony, a key-value store, and a Starknet provider (`RpcProvider` from starknet.js fits). On the web they are WebAuthn, `localStorage` and an `RpcProvider`; on React Native, a native passkey module and AsyncStorage.

```ts
const account = accountClient({
  service: "https://api.cagecalls.test/account",
  readApi: "https://api.cagecalls.test",
  origin: "https://cagecalls.test",
  rpId: "cagecalls.test",
  gacha: GACHA,
  calls: TOKEN,
  chain: provider,
  passkey: nativePasskey,
  storage: { get: (k) => asyncStorage.getItem(k), set: (k, v) => asyncStorage.setItem(k, v) },
  fetch: fetcher,
});
```

`passkey.create({ challenge, rpId })` returns `{ attestationObject, clientDataJSON }` and `passkey.get({ challenge, rpId })` returns `{ credentialId, authenticatorData, clientDataJSON, signature }`, all as bytes, from a resident ES256 credential with user verification. `origin` and `rpId` are the CageCalls web address the passkey is bound to.

## 2. Sign in, then the passkey the first time

```ts
await account.sendCode(email);
await account.signInWithCode(email, code);
let { me } = await account.wallet();
if (!me) { await account.createPasskey(); me = (await account.wallet()).me!; }
```

Social sign-in: `await account.socialSignInUrl(provider, back)` returns the provider's URL to open; the service redirects back to `back` with its session cookie. `account.providers()` lists the configured providers.

## 3. The play session

One passkey prompt opens a session; its key stays on the device and signs every game action after it.

```ts
const store = await account.store(me);
if (!live(store.get().session)) await account.openSession(me, store);
```

`account.revokeSession(me, store)` ends it early (one passkey prompt).

## 4. Reads

```ts
const matches = await account.read("/v1/matches", { league: 1 });
const mine = await account.read("/v1/picks", { player: me.address });
```

The type `Api` lists every route with its query and its answer. A failed read throws `ReadError`; it never answers an empty list.

## 5. Actions: pick, claim, strike, keep

`act` stores the signed action before sending it, resends that same signed action after a lost answer, and returns `true` only once the effect of the action asked for is read back. It returns `false` when it finished an older stored action instead; call it again. `say` receives the status lines.

A pick takes the match's one stake (`stakeAmount` from `/v1/matches`) and the locked amount the player was quoted (`QUOTED`, `quote(...).lockedAmount`): a pick that would lock less, because other picks moved the odds first, is refused with `odds moved`, and nothing is spent. For a match staked in a token (`stakeToken` not `0x0`) the same action first approves exactly that stake to the League; a virtual match takes `VIRTUAL_UNIT` and no approve.

```ts
await account.act(me, store, "pick", matchId, [tokenCalls(TOKEN).approve(LEAGUE, STAKE), leagueCalls(LEAGUE).pick(matchId, 0, STAKE, QUOTED)], say);
```

Claim with the bonus roll: the claim records the roll; its result is known from the entropy block's hash as soon as that block is sealed (show it then), and `settleClaim` credits the tickets 10 blocks later.

```ts
await account.act(me, store, "claim", matchId, [leagueCalls(LEAGUE).claim(matchId)], say);
const pick = await account.myPick(matchId, me.address);
if (pick?.claim.kind === "rollPending") {
  const block = pick.claim.entropyBlock, sealed = await provider.getBlock(block);
  const won = ticketRoll(BigInt(pick.lockedAmount), rollRandom(CHAIN, LEAGUE, BigInt(matchId), me.address, BigInt(block), sealed.block_hash), STAKE);
  if ((await provider.getBlockNumber()) >= block + 10) await account.act(me, store, "settleClaim", matchId, [leagueCalls(LEAGUE).settleClaim(matchId, me.address)], say);
```

Strike, then reroll (the same call while a relic is in escrow) or keep. The relic drawn is known when the strike's block is sealed: `poolView` replays the pool from the read API plus the player's own receipts.

```ts
await account.act(me, store, "strike", matchId, [gachaCalls(GACHA).strike(matchId)], say);
const view = await account.poolView(matchId, me.address);
if (view.escrow) await account.act(me, store, "strike", matchId, [gachaCalls(GACHA).strike(matchId)], say);
await account.act(me, store, "keep", matchId, [gachaCalls(GACHA).keep(matchId)], say);
```

A kept relic is minted when its keep settles. The relay puts settles after a keep, so a keep whose strike is at least `SETTLE_BLOCKS` old mints in its own transaction. Otherwise `poolView` gives `ahead` (actions still to settle, up to the player's last) and `mintsAt` (the block from which they can). From that block, `gachaCalls(GACHA).settleAhead(matchId, view.ahead)`, sent with `act(..., "settle", ...)`, settles them all, at most `MAX_CALLS` (the relay's limit per transaction).

## 6. Bring relics from the Controller

For a player whose new account is not linked yet (`/v1/migration?new=` answers `null`): connect the old Controller account, ask `migrationCalls` with an empty signature what it would send, and stop if that is only the link (nothing held). Otherwise sign `linkTypedData` once with the old account (show `consentText` first), then send each batch with `act` ("link" for the first batch, "migrate" for relic batches) until `migrationCalls` answers `[]`. Running it again resumes. The event reads start at the first block `SEPOLIA` names.

```ts
const preview = await migrationCalls(provider, SEPOLIA, oldAccount.address, me.address, []);
if (preview.flat().some((c) => entrypointOf(c) !== "link")) {
  const signature = await oldAccount.signMessage(linkTypedData("SN_SEPOLIA", RELIC, oldAccount.address, me.address));
```

## 7. Sign in with a linked Controller

A player whose Controller is already linked (`RelicNFT.linked(old)` is not zero) signs in with it, with no email and no new passkey: the service hands out a one-time, short-lived challenge, the Controller signs `signInTypedData(chainId, origin, controller, challenge)`, and the service checks that signature with the Controller account's `is_valid_signature` on chain and opens the session of the account whose wallet the link points to. Then `account.wallet()` answers as after any sign-in.

```ts
const controller = { address: "0xd1d", signMessage: async (t: TypedData) => { assert.deepEqual(t, signInTypedData("SN_SEPOLIA", ORIGIN, "0xd1d", "c0ffee")); return ["0x3", "0x4"]; } };
await account.signInWithController("SN_SEPOLIA", controller);
```

## 8. Operate a league

The league's admin or one of its operators sends these from an ordinary Starknet account (`operator`, an `Account` from starknet.js), in this order. `send` waits for each transaction, then gives it to the read API, so apps show it at once. `ingester` tries again while the read API's node has not seen the transaction yet, and logs a refusal instead of throwing: the transaction itself has landed.

```ts
const league = leagueCalls(LEAGUE), ingest = ingester(readApi, console.error);
const send = async (...calls: Call[]) => {
  const { transaction_hash } = await operator.execute(calls.map((c) => ({ contractAddress: c.to, entrypoint: entrypointOf(c), calldata: c.calldata })));
  const receipt = await provider.waitForTransaction(transaction_hash);
  if (receipt.execution_status !== "SUCCEEDED") throw new Error(`${transaction_hash} reverted`);
  await ingest(transaction_hash);
};
```

**1. Participants.** Each fighter or team once per league, under an id you choose (not 0). The same participant again changes nothing; `updateParticipant` changes the name or the details (at most 100 and 1,000 bytes).

```ts
const red = { leagueId: 1, participantId: 501n, name: "Jimmy Shock", details: "Welterweight" };
const blue = { leagueId: 1, participantId: 502n, name: "Ronin Sato", details: "Welterweight" };
await send(league.registerParticipant(red), league.registerParticipant(blue));
```

**2. The match.** Its terms can never be edited. Times are in seconds: `opensAt` before `closesAt`, `resolveAt` at `closesAt` or at most 30 days after it, `challengeSeconds` at most 7 days. `ammaOutcomes` makes two fighters at even odds and a Draw nobody can pick; for other odds give 2 to 8 outcomes with their own seeds (`seedAmounts` splits a total by weight). `stakeToken` is `0x0` with a stake of `VIRTUAL_UNIT`, or an allowed token (`read("/v1/tokens", {})`) with the one stake every pick takes.

```ts
const corner = (p: typeof red) => ({ participantId: p.participantId, label: p.name, category: p.details });
await send(league.createMatch({
  matchId, leagueId: 1, seasonId: 1n, eventName: "AMMA Fight Night 12", sponsor: 0n,
  opensAt: now, closesAt: now + DAY, resolveAt: now + DAY, challengeSeconds: 3600,
  outcomes: ammaOutcomes(corner(red), corner(blue)), stakeToken: "0x0", stakeAmount: VIRTUAL_UNIT,
}));
```

**3. Open the picks**, before `closesAt`. For a match staked in a token the sender pays the sum of its seeds: put `tokenCalls(token).approve(LEAGUE, sum)` before it in the same `send`.

```ts
await send(league.openPicks(matchId));
```

Picks close by themselves at `closesAt`; `closePicks(matchId)` closes them earlier. `cancelMatch(matchId, 0, "reason")` voids the match and refunds every pick, only before `closesAt`.

**4. The result**, from `resolveAt` on: the revision (0 for the first proposal), then the index of the winning outcome. `proposeVoid(matchId, 0, "reason")` refunds every pick instead. A reason is at most 31 ASCII characters.

```ts
await send(league.proposeOutcome(matchId, 0, 0));
```

To correct a proposal within `challengeSeconds`, propose again with the match's current revision:

```ts
const getMatch = async () => parseMatch(await provider.callContract({ contractAddress: LEAGUE, entrypoint: "get_match", calldata: [String(matchId)] }));
const proposed = await getMatch();
if (proposed?.status.kind === "pending") await send(league.proposeOutcome(matchId, proposed.status.revision, 1));
```

**5. Make it final**, `challengeSeconds` after the last proposal (with a window of 0 the proposal is final at once). Anyone may send it. With no result 30 days after `resolveAt`, it voids the match.

```ts
await send(league.finalizeResult(matchId));
const match = await getMatch();
```

**6. The relics.** Pin the artwork first, then the metadata JSON that links it; `tokenUri` is the pinned metadata's link. **A definition can never be edited**: a wrong link stays wrong. It takes an account with the RelicNFT curator role. The definition's id is computed from its season, fight, fighters, index and rarity, never given. One definition per rarity, 0 to 6, at most 20 per call.

```ts
const relic = (rarity: number, tokenUri: string): RelicDefinition => ({
  seasonId: 1n, fightId: matchId, fighterId: red.participantId, opponentId: blue.participantId, relicIndex: Math.min(rarity + 1, 6), rarity,
  eventName: "AMMA Fight Night 12", tokenUri, firstEdition: 1, maxEditions: 10_000, sponsor: "", fightTimestamp: now + DAY,
  mediaUri: "", mediaType: 1, category: 0, moveType: "front_kick", moveName: "Front Kick", relicType: "knockout", style: "Muay Thai", weightClass: "Welterweight",
  intent: 0, effectVector: 0, targetZone: 0, power: 8, speed: 7, control: 5, risk: 4, complexity: 3, versatility: 6,
  comboFlags: 0, tags: 0n, linkableToTags: 0n, requiresTagsBefore: 0n,
});
const pinned = Array.from({ length: 7 }, (_, rarity) => `ipfs://pinned-metadata/${rarity}.json`);
const deck = pinned.map((tokenUri, rarity) => relic(rarity, tokenUri));
await send(relicCalls(RELIC).registerDefinitions(deck));
```

| Field | Values |
| --- | --- |
| `relicIndex` | 1 to 6 |
| `power`, `speed`, `control`, `risk`, `complexity`, `versatility` | 1 to 10 |
| `mediaType` | 0 image, 1 video, 2 GIF, 3 other |
| `category` | 0 strike, 1 grapple, 2 defense, 3 movement, 4 special |
| `intent` | 0 attack, 1 defend, 2 reposition, 3 control, 4 feint, 5 setup |
| `targetZone` | 0 head, 1 body, 2 legs, 3 weapon, 4 shield, 5 none |
| `sponsor`, `mediaUri`, `moveType`, `moveName`, `relicType`, `style`, `weightClass` | at most 31 ASCII characters, or empty |
| `eventName`, `tokenUri` | at most 256 and 1,024 bytes |

**7. Open the pool** of a final match that has winners, with its seven definition ids in order of rarity. Each rarity's `maxEditions` must cover what the pool takes of it, at most one relic per winner in all.

```ts
if (match?.status.kind === "finalized" && match.status.winnerCount > 0) await send(league.openPool(matchId, deck.map(relicDefinitionId)));
```

After the result, `withdrawSponsor(matchId)` pays the funder of a token match what the winners do not take, once.

## 9. Decode what the chain answers

`parseMatch`, `parsePick` and `parseParticipant` decode the felts of `get_match`, `pick_of` and `participant` (`null` when there is none); `parseParticipantSet` decodes a `ParticipantSet` event. `quote(stake, numerator, denominator, stake)` gives the locked amount and `ticketRoll(locked, random, stake)` the tickets: the match's stake is the unit of both. A won claim settles as `{ kind: "won", amount, tickets }` (amount 0 when virtual), a void one as `{ kind: "refunded", amount }`.

## Not proven on mobile

- A passkey inside the mobile app shell: it needs the real CageCalls domain (the passkey's relying party, with its association files); nothing here has run on Android or iOS.
- The player's flow is proven by the web app on Sepolia. The operator's calls are proven against the contracts' compiled ABI, and their flow against fakes.
