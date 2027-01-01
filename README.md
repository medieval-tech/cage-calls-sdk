# @medievaltech/cage-calls-sdk

The one client for CageCalls: the account (sign-in, passkey, play session, relay), the transaction builders for the League, its prize pools and the prize contracts, the read API client, and the migration from the old Controller account. The CageCalls web app is built on it; a mobile app and an operator's portal make the same calls.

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

The app supplies three things the SDK cannot do itself: the passkey ceremony, a key-value store, and a Starknet provider: `chainReader(rpcUrl)` from the SDK, a starknet.js `RpcProvider` that reads at the pre-confirmed block an action ends on. On the web they are WebAuthn, `localStorage` and `chainReader`; on React Native, a native passkey module and AsyncStorage. The live feed (section 4) uses the runtime's own `WebSocket`.

```ts
const account = accountClient({
  deployment: SEPOLIA,
  service: "https://api.cagecalls.test/account",
  readApi: "https://api.cagecalls.test",
  origin: "https://cagecalls.test",
  rpId: "cagecalls.test",
  chain: provider,
  passkey: nativePasskey,
  storage: {
    get: (k) => asyncStorage.getItem(k),
    set: (k, v) => asyncStorage.setItem(k, v),
    remove: (k) => asyncStorage.removeItem(k),
    keys: async (prefix) => (await asyncStorage.getAllKeys()).filter((k) => k.startsWith(prefix)),
  },
  fetch: fetcher,
});
```

The SDK never has a key sign what the service alone says: it works out every transaction and play-session hash from what you asked for, and signs the service's own challenges only in their one shape. Anything else throws with `code: "swapped"` and nothing is sent.

`passkey.create({ challenge, rpId, user })` makes the passkey as `user`: a new random id every time, so it never overwrites another on the device, named by the player's email; it returns `{ attestationObject, clientDataJSON }` and `passkey.get({ challenge, rpId })` returns `{ credentialId, authenticatorData, clientDataJSON, signature }`, all as bytes, from a resident ES256 credential with user verification. `origin` and `rpId` are the CageCalls web address the passkey is bound to. When `passkey.get` also receives `credentialId`, offer only that passkey: the SDK names the wallet's own (`me.credentialId`) at every step it signs, and after a recovery's `create` the passkey just made, so the phone never offers another account's. Only a cancel from a signed-out device names none. Both must ask for the person to be verified (`userVerification: "required"`): the service refuses an answer that only shows a touch.

Android gives an app its own origin, which the wallet refuses, so there the passkey step is done on the CageCalls site in a browser tab. Pass `passkey: "tab"` and `open` instead: `open(url)` opens `url` in a tab of a browser you name (a Custom Tab with that browser's package, so that no other app is offered the link) and resolves with the whole address the player came back on, or `null` when they came back without one. The app registers that address' scheme: `com.cagecallsmobile.amma://` on Sepolia, `xyz.medievaltech.amma://` on mainnet. A website of ours on another `cagecalls.io` host (the admin portal) does the same with `open` a popup, `back` its return address, one of `portals` in the deployment file (the service refuses another), and `fetch` sending the site's cookie (`credentials: "include"`); the service answers its origin's requests, preflight included. Every other call in this guide stays the same. `createPasskey`, `openSession`, `revokeSession`, `send`, `beginRecovery` and `cancelRecovery` each open one tab and need a signed-in player; playing opens none. A step that did not come back throws `not_back`: nothing was sent, ask again. On iOS keep the native passkey and give `open` too: the Controller's move always runs in the tab (section 6). `openAsk` and `answerAsk` are the site's half of that tab, not for an app.

A native app keeps every cookie the service sets, with its end, through a restart of the app, and sends them back with no `Origin` header; never set one. One is the session's; another ties an emailed code to the app that asked for it, so a code asked for elsewhere does not sign in here. A request whose `Origin` is not the site's is refused.

## 2. Sign in, then the passkey the first time

```ts
await account.sendCode(email);
await account.signInWithCode(email, code);
let { me } = await account.wallet();
if (!me) { await account.createPasskey(); me = (await account.wallet()).me!; }
```

Social sign-in: `await account.socialSignInUrl(provider, back)` returns the provider's URL to open; the service redirects back to `back` with its session cookie. `account.providers()` lists the configured providers. `await account.proof()` returns a token that proves to our backend, for 120 s, that the signed-in player owns its wallet (`account/ACCOUNT.md`, `POST /proof`): send it with the one request it is for. `account.signOut()` ends this device's sign-in, `account.signOut(true)` every device's, for a lost phone.

`await account.deleteAccount(me)` deletes the account after one passkey prompt (`me` is `null` for a player with no wallet, who needs a code sign-in from the last 10 minutes) and removes what the SDK kept on the device. Before you call it, show what is left in the wallet and offer to send it: nothing can move it afterwards. `/v1/nfts` misses the prize contracts whose row in a league's `prizeContracts` (`/v1/leagues`) has no `listed: true`: name them too. It returns a receipt, a token valid 24 h that proves to our backend that this wallet's account was deleted (send it as the bearer of `DELETE <backend>/profiles/<wallet>`: 204 is done, 400 and 401 are final, after anything else send the same one again), or `null` for a player with no wallet; it is not a `proof()`, and neither passes for the other. If the answer is lost, the SDK asks again for up to 30 s with no second prompt, then throws `code: "timeout"`: the account may be deleted, so call it again with the same `me` while the app still has it. A refusal carries `error`, `"bad_signature"` or `"not_fresh"`, and nothing is deleted. In tab mode the site's page shows that list too. The wallet stays on chain, and the public player name and picture are deleted by the backend, not by this call.

## 3. The play session

One passkey prompt opens a session for `SESSION_SECONDS`, 7 days; its key stays on the device and signs every game action after it. The game opens a player session, which makes the game's calls and no admin call. An app that runs leagues (the admin portal) sets `sessionFor: "operator"` in `accountClient`, and its session makes only those calls; the site's tab says which one it opens. A wallet that does both keeps one of each, one per app. `act` refuses a call outside the app's list before anything is signed, as `not_allowed`.

```ts
const store = await account.store(me);
if (!live(store.get().session)) await account.openSession(me, store);
```

`account.revokeSession(me, store)` ends it early (one passkey prompt, or none when the chain already shows it revoked).

## 4. Reads

```ts
const matches = await account.read("/v1/matches", { league: 1 });
const match = matches.find((m) => m.matchId === matchId)!;
const mine = await account.read("/v1/picks", { player: me.address });
```

The type `Api` lists every route with its query and its answer. A failed read throws `ReadError`; it never answers an empty list.

A screen does not read: it subscribes to `account.feed`, which reads each route once, then changes the answer in place from the rows the service pushes, the player's own and everyone else's. Never poll or read again after an action. `subscribe` returns the call that ends it, and the one socket is open while anything is subscribed; `get` returns the same object until something changed, so it fits React's `useSyncExternalStore`. After a lost connection or a missed message the feed reads again by itself. Call `account.feed.wake()` when the app comes back to the front.

```ts
const leave = account.feed.subscribe("/v1/picks", { player: me.address }, () => {
  const { data, error } = account.feed.get("/v1/picks", { player: me.address });
  show(data ?? [], error);
});
```

`/v1/nfts` is the whole list there, and `/v1/analytics` is read again at most once a minute, when something changed.

## 5. Actions: pick, claim, strike, keep

`act` stores the signed action before sending it, resends that same signed action after a lost answer (when the paymaster refuses that resend as a duplicate and the nonce is still unused, it signs the same calls again at the same nonce with an earlier deadline, so only one of them can land), and returns `true` once the chain shows that the transaction of the action asked for ran, pre-confirmed included: a transaction runs all its calls or none, so nothing is read back. The first pre-confirmed read the SDK makes after it waits for that transaction's receipt, one more request, so it does not answer from a node that has not seen the action yet; a receipt no node shows within 3 seconds is no longer waited for. It returns once the feed holds what the action changed; when the push does not come within 3 seconds the SDK reads the transaction's receipt instead. It returns `false` when it finished an older stored action instead; call it again. `say` receives the status lines.

A pick takes the match's one stake (`stakeAmount` from `/v1/matches`) and the locked amount the player was quoted (`QUOTED`, `quote(...)`): a pick that would lock less, because other picks moved the odds first, is refused with `odds moved`, and nothing is spent. On a staked match a side whose liability plus that amount passes the pot plus the stake is refused with `side full`, which `sideFull(stake, numerator, denominator, liability)` tells first. For a match staked in a token (`stakeToken` not `0x0`) the same action first approves exactly that stake to the League; a virtual match takes `VIRTUAL_UNIT` and no approve.

```ts
await account.act(me, store, "pick", matchId, [tokenCalls(TOKEN).approve(LEAGUE, STAKE), leagueCalls(LEAGUE).pick(matchId, 0, STAKE, QUOTED)], say);
```

`claim` takes one match or many and runs the whole claim: it sends `claim` for the picks not claimed yet, 8 a transaction, waits once for the bonus rolls (10 blocks, about 20 s), sends `settle_claim`, and returns once the tickets are credited, so they can be used. `ticketsKnown` gives a pick's tickets as soon as its roll is known, 4 to 5 s after the claim, and `undefined` before; call it each time the feed changes `/v1/picks`. `finished` holds the matches whose result pays the player's pick.

```ts
const won = (await account.read("/v1/picks", { player: me.address })).filter((p) => p.claim.kind !== "settled" && finished.has(p.matchId)).map((p) => p.matchId);
const claiming = account.claim(me, store, won);
const tickets = await account.feed.until("/v1/picks", { player: me.address }, (picks) => ticketsKnown(SEPOLIA, picks.find((p) => p.matchId === matchId)!, match), 60);
await claiming;
```

It stores nothing: what is left to do is read from `/v1/picks`, so after a closed app or a lost answer call it again with the same matches and it goes on. The nonce comes from the calls and a 2-minute window, so the same claim sent again by another tab or device cannot run twice. It leaves the saved action alone: the player can pick or strike meanwhile. A match the League refuses does not stop the others: `claim` ends with that refusal once they are done, and `failed` on the error lists the matches it concerns.

Strike, then reroll (another `strike` while a prize is in `escrow`) or `keep`. Starting from a fresh pool for this player, this example rerolls once if a spare ticket and another free entry are left. The last ticket or the last free entry keeps the prize automatically, so it sends `keep` only when a prize is still in `escrow`.

After each action, wait for `poolView` to include it in `count` and for `cursor` to reach `last`: a strike needs its block hash before `poolView` can show the draw. Before rerolling, read `remaining` from `/v1/pools` once its `queued` reaches `last`. That count already excludes entries reserved by other players' strikes waiting for a block hash, whereas `poolView.remaining` only deducts prizes once drawn. Both `escrow` and `kept` carry `entry`, `line` and `prize`, where `prize.value` is the amount for `tokens`, the token ID for `nft` or the definition for `mint`.

```ts
const player = me, pool = gachaCalls(GACHA);
const play = async (action: "strike" | "keep", count: number) => {
  const build = pool[action];
  const sent = await account.act(player, store, action, matchId, [build(matchId)], say);
  if (!sent) throw new Error("An earlier action finished. Check the pool before continuing.");
  return account.feed.until("/v1/pool-events", { match: matchId }, (events) => {
    const view = poolView(events, GACHA, matchId, player.address);
    return view.count >= count && view.cursor >= view.last ? view : undefined;
  }, 20);
};
let view = await play("strike", 1);
if (view.escrow && view.tickets > 0) {
  const free = await account.feed.until("/v1/pools", {}, (pools) =>
    pools.find((p) => p.matchId === matchId && BigInt(p.queued) >= view.last)?.remaining, 20);
  if (free > 0) view = await play("strike", view.count + 1);
}
if (view.escrow) await play("keep", view.count + 1);
await account.bring(me, store, matchId, (state) => {});
```

Call `account.bring` after the last action to deliver the prize without another tap. When the player returns, call it for each pool in `/v1/tickets` where a kept prize is not delivered yet. It says `drawing` until the draw is known and `arriving` once a prize is kept, waits for the first block in which the player's last action can settle (10 blocks after a strike), settles up to that action and no further, and returns once the prize is in the wallet; it returns at once when the player kept nothing. A stranger, or another device, that settles first is no error. When the prize contract refused the delivery it asks for it once more, then throws: the prize stays the winner's and the next call tries again. Run one at a time for a pool, and only while play is unlocked; it signs with the play session and never disturbs an action saved on the device. Never show a block count: the prize is the player's as soon as it is drawn and kept.

### Send a token or a relic

One passkey prompt sends one token amount or one relic. The SDK builds and signs it alone; the play session cannot send.

```ts
const { address, used } = await account.checkAddress(me, friend);
await account.send(me, { token: TOKEN, amount: 5n * STAKE }, address, !used);
await account.send(me, { collection: RELIC, tokenId: 9n }, address, !used);
```

`used: false` means nothing was ever used at that address: warn the player, since a typo cannot be undone, and pass the last argument as `true` only after they chose to go on. Both calls throw `not_address`, `cut_address` (no wallet there and fewer than 64 digits pasted), `not_wallet` (zero, a token, a contract) or `own_wallet`, and `send` throws `not_held` (more than the balance, or a relic gone), before any prompt. Show and copy every wallet address with `fullAddress(address)`: it gives all 64 digits, in the mixed case that lets `checkAddress` catch a typo.

The signed send is kept on the device until the chain settles it, so a lost answer never pays twice. `send` returns only once the wallet's own `TransactionExecuted` event carries the hash the passkey signed. `unsent`: not confirmed yet; `reason` is the service's own code when it refused, `limit` for the day's limit. `openSends(me)` reads the ones still open from the device: show each (`sendingOf(open.call)`) and call `checkSend(me, open)`, which checks and posts that same signed send, never signs, and ends like `send`. `send` refuses with `unsent` while one is open. `expired`: its deadline passed on chain without that event; nothing left the wallet.

## 6. Bring relics from the Controller

For a player whose new account is not linked yet (`/v1/migration?new=` answers `null`): connect the old Controller account, ask `migrationCalls` with an empty signature what it would send, and stop if that is only the link (nothing held). Otherwise show `consentText` and let the old account sign the link once with `signLink`: it throws `wrong_wallet` for a recovered wallet whose guardian was ever dropped on chain, since someone else may have held it (read once, from `guardianFromBlock` of the deployment; a failed read throws), `outdated` before play is unlocked on this device, and `recovering` while the wallet is being recovered. Then send each batch with `act` ("link" for the first batch, "migrate" for relic batches) until `migrationCalls` answers `[]`. Running it again resumes. The event reads start at the first block `SEPOLIA` names.

```ts
const preview = await migrationCalls(provider, SEPOLIA, oldAccount.address, me.address, []);
if (preview.flat().some((c) => entrypointOf(c) !== "link")) {
  const signature = await account.signLink(me, store, oldAccount);
```

An app cannot sign with the old Controller. Call `await account.move()` instead, with `open` given to `accountClient` whichever passkey the app uses: it opens the site's move in the tab, where one passkey prompt signs that tab in to this account with a play key that lasts an hour, the player connects the Controller, the site moves everything as above, and the tab signs out before it comes back. It resolves once the tab is back and tells nothing else: read `/v1/migration?new=` for what moved. A tab closed before the end leaves that browser signed in until it closes, and the hour's key ends by itself; it replaces any play key that browser held for this wallet, so the next play there asks the passkey again.

## 7. Sign in with a linked Controller

A player whose Controller is already linked (`RelicNFT.linked(old)` is not zero) signs in with it, with no email and no new passkey: the service hands out a one-time, short-lived challenge, the Controller signs `signInTypedData(chainId, origin, controller, challenge)`, and the service checks that signature with the Controller account's `is_valid_signature` on chain and opens the session of the account whose wallet the link points to. Then `account.wallet()` answers as after any sign-in.

```ts
const controller = { address: "0xd1d", signMessage: async (t: TypedData) => { assert.deepEqual(t, signInTypedData("SN_SEPOLIA", ORIGIN, "0xd1d", "c0ffee")); return ["0x3", "0x4"]; } };
await account.signInWithController(controller);
```

## 8. Operate a league

The league's admin or one of its operators sends these from an ordinary Starknet account (`operator`, an `Account` from starknet.js), in this order. `send` waits for each transaction, then gives it to the read API, so apps show it at once. `ingester` logs a refusal instead of throwing: the transaction itself has landed.

```ts
const league = leagueCalls(LEAGUE), ingest = ingester(readApi, console.error);
const send = async (...calls: Call[]) => {
  const { transaction_hash } = await operator.execute(calls.map((c) => ({ contractAddress: c.to, entrypoint: entrypointOf(c), calldata: c.calldata })));
  const receipt = await provider.waitForTransaction(transaction_hash);
  if (receipt.execution_status !== "SUCCEEDED") throw new Error(`${transaction_hash} reverted`);
  await ingest(transaction_hash);
};
```

A website of ours signed in with a passkey wallet (the admin portal) sends the same calls from its operator session instead (`sessionFor: "operator"`, section 3), with no prompt: `send` becomes `await account.act(me, store, "operate", match, calls, say)`, `match` the match the calls are about, `"0"` for none. It resolves once the chain ran the transaction; the last event `say` gets, `stage: "done"`, carries the `txHash` the service answered, and the service gives it to the read API itself. When that answer was lost and the chain already shows the send's nonce used, the send is done without a hash: show it done, and read what it changed from the read API. The session runs the League's operator calls (`OPERATOR_METHODS`, `session.ts`) and a curator's `register_definitions`, at most `MAX_CALLS` calls a send (`calls.ts`) and `CALLDATA_FELTS` calldata felts a call, `ACTIONS_PER_DAY` sends a day per wallet (both in `account/src/service.ts`); an approve of a stake goes in the same send as its `open_picks`. A refusal throws an error whose `reason` is the service's code (`not_allowed`, `limit`, `paymaster`) and whose message says why, the paymaster's reason included. One send is kept until the chain has it or it expires (`PLAY_SECONDS`, `execution.ts`): the next `act` sends it first.

**1. Participants.** Each fighter or team once per league, under an id you choose (not 0). The same participant again changes nothing; `updateParticipant` changes the name or the details (at most 100 and 1,000 bytes).

```ts
const red = { leagueId: 1, participantId: 501n, name: "Jimmy Shock", details: "Welterweight" };
const blue = { leagueId: 1, participantId: 502n, name: "Ronin Sato", details: "Welterweight" };
await send(league.registerParticipant(red), league.registerParticipant(blue));
```

**2. The match.** Its id is your league's id and a number you choose, never used before: `matchIdOf(league, number)`. Its terms can never be edited. `ticketCap` is the most tickets a winner can get (AMMA uses 10, at most 100); with 0 the match has no prizes and a claim only pays the stake. `title` may be empty: apps then show the labels. Times are in seconds: `opensAt` before `closesAt`, `challengeSeconds` at most 7 days. `ammaOutcomes` makes two fighters at even odds; a fight that ends in a draw is then a `void` result, which refunds every pick. A league that lets players pick the draw gives it as one more outcome, with `participantId: 0n`. For other odds give 2 to 32 outcomes with their own seeds (`seedAmounts` splits a total by weight). `stakeToken` is `0x0` with a stake of `VIRTUAL_UNIT`, or a token with `allowed: true` in `read("/v1/tokens", {})` (the list also keeps tokens switched off since, so their holders can still send them) with the one stake every pick takes.

```ts
const corner = (p: typeof red) => ({ participantId: p.participantId, label: p.name });
const matchId = matchIdOf(1, 12);
await send(league.createMatch({
  matchId, seasonId: 1n, eventName: "AMMA Fight Night 12", title: "",
  opensAt: now, closesAt: now + DAY, challengeSeconds: 3600,
  outcomes: ammaOutcomes(corner(red), corner(blue)), stakeToken: "0x0", stakeAmount: VIRTUAL_UNIT, ticketCap: 10,
}));
```

**3. Open the picks**, before `closesAt`. For a match staked in a token the sender pays the sum of its seeds: put `tokenCalls(token).approve(LEAGUE, sum)` before it in the same `send`.

```ts
await send(league.openPicks(matchId));
```

Picks close by themselves at `closesAt`; `closePicks(matchId)` closes them earlier. `cancelMatch(matchId, 0, "reason")` voids the match and refunds every pick, only before `closesAt`.

**4. The result**, at any time (it closes picks): the revision (0 for the first proposal), then the index of the winning outcome. `proposeVoid(matchId, 0, "reason")` refunds every pick instead. A reason is at most 31 ASCII characters.

```ts
await send(league.proposeOutcome(matchId, 0, 0));
```

To correct a proposal within `challengeSeconds`, propose again with the match's current revision:

```ts
const getMatch = async () => parseMatch(await provider.callContract({ contractAddress: LEAGUE, entrypoint: "get_match", calldata: [String(matchId)] }));
const proposed = await getMatch();
if (proposed?.status.kind === "pending") await send(league.proposeOutcome(matchId, proposed.status.revision, 1));
```

**5. Make it final**, `challengeSeconds` after the last proposal (with a window of 0 the proposal is final at once). Anyone may send it. With no result 30 days after picks closed, it voids the match.

```ts
await send(league.finalizeResult(matchId));
const match = await getMatch();
```

**6. The relics,** for AMMA. Pin the artwork first, then the metadata JSON that links it; `tokenUri` is the pinned metadata's link. **A definition can never be edited**: a wrong link stays wrong. It takes an account with the RelicNFT curator role. The definition's id is computed from its season, fight, fighters, index and rarity, never given. At least one definition per rarity that will have winners; `rarity` is the stored number, the first of `stored` in `RARITIES`. At most 20 per call.

```ts
const relic = (rarity: number, tokenUri: string): RelicDefinition => ({
  seasonId: 1n, fightId: BigInt(matchId), fighterId: red.participantId, opponentId: blue.participantId, relicIndex: Math.min(rarity + 1, 6), rarity,
  eventName: "AMMA Fight Night 12", tokenUri, firstEdition: 1, maxEditions: 10_000, sponsor: "", fightTimestamp: now + DAY,
  mediaUri: "", mediaType: 1, category: 0, moveType: "front_kick", moveName: "Front Kick", relicType: "knockout", style: "Muay Thai", weightClass: "Welterweight",
  intent: 0, effectVector: 0, targetZone: 0, power: 8, speed: 7, control: 5, risk: 4, complexity: 3, versatility: 6,
  comboFlags: 0, tags: 0n, linkableToTags: 0n, requiresTagsBefore: 0n,
});
const deck = [0, 3, 5, 6].map((rarity) => relic(rarity, `ipfs://pinned-metadata/${rarity}.json`));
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

**7. The reveal** of a final match that has winners: one transaction that registers the relics, approves the tokens and NFTs given as prizes, and opens the pool with exactly one prize per winner, in at most 50 lines. Nothing opens a pool but this, and its prizes can never change. `ammaPrizes` is AMMA's mix; another league gives its own list, such as `{ kind: "tokens", contract, value: 5n * 10n ** 18n, count: winners }`. The sender pays the tokens and NFTs. A token must be allowed on the League, an NFT contract allowed for your league.

```ts
if (match?.status.kind === "finalized" && match.status.winnerCount > 0) {
  const winners = match.status.winnerCount, artworks = deck.map((d) => ({ rarity: d.rarity, definitionId: relicDefinitionId(d) }));
  await send(...reveal(SEPOLIA, { match: matchId, winners, prizes: ammaPrizes(RELIC, winners, artworks), register: [registerDefinitions(RELIC, deck)] }));
}
```

The league's admin changes its name and look with `setLeague(leagueId, name, leagueDetails({ color, match, prize }))`; apps read them with `leagueLook(details)`.

After the result, `withdrawSponsor(matchId)` pays the funder of a token match what the winners do not take, once.

## 9. Decode what the chain answers

`parseMatch`, `parsePick` and `parseParticipant` decode the felts of `get_match`, `pick_of` and `participant` (`null` when there is none); `parseParticipantSet` decodes a `ParticipantSet` event. `quote(stake, numerator, denominator)` gives the locked amount. `ticketsFor(locked, match)` gives its tickets and the chance of one more, and `ticketRoll(locked, random, match)` the tickets after the roll: both read the match's `stakeAmount`, the unit of a ticket, and its `ticketCap`, 0 for a match without prizes. A won claim settles as `{ kind: "won", amount, tickets }` (amount 0 when virtual), a void one as `{ kind: "refunded", amount }`.

## Not proven on mobile

- A passkey inside the mobile app shell: it needs the real CageCalls domain (the passkey's relying party, with its association files); nothing here has run on Android or iOS.
- The player's flow is proven by the web app on Sepolia. The operator's calls are proven against the contracts' compiled ABI, and their flow against fakes.
