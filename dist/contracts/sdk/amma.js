import { hash, shortString } from "starknet";
import { call, text } from "./calls.js";
import { LEAGUE_SPAN, VIRTUAL_UNIT, limbs } from "./league.js";
export const AMMA_LEAGUE = 1;
export const leagueOf = (match) => Number(BigInt(match) / LEAGUE_SPAN) || AMMA_LEAGUE;
export const RARITIES = [
    { name: "Shiny Mythic", stored: [6], cards: 1, share: 0 },
    { name: "Mythic", stored: [5], cards: 1, share: 3 },
    { name: "Rare", stored: [3, 4], cards: 2, share: 10 },
    { name: "Common", stored: [0, 1, 2], cards: 1, share: 98 },
];
const rarityOf = (stored) => RARITIES.find((r) => r.stored.includes(stored)) ?? (() => { throw new Error(`no rarity ${stored}`); })();
export function ammaMix(winners) {
    let left = winners;
    return RARITIES.map(({ cards, share }) => {
        const count = Math.min(left, cards * Math.max(1, Math.floor(((winners - 1) * share) / 98)));
        left -= count;
        return count;
    });
}
export function ammaPrizes(relic, winners, artworks) {
    const mix = ammaMix(winners);
    return RARITIES.flatMap((rarity, i) => {
        const mine = artworks.filter((a) => rarityOf(a.rarity) === rarity);
        if (mix[i] > 0 && mine.length === 0)
            throw new Error(`${rarity.name} has ${mix[i]} winners and no artwork`);
        return mine.map(({ definitionId }, n) => ({ kind: "mint", contract: relic, value: definitionId, count: Math.floor((mix[i] + mine.length - 1 - n) / mine.length) })).filter((p) => p.count > 0);
    });
}
export const ammaOutcomes = (a, b) => [a, b].map((fighter) => ({ ...fighter, seed: VIRTUAL_UNIT }));
export function registeredDefinitionId(legacy, rarity) {
    return BigInt(hash.computePoseidonHashOnElements([...limbs(legacy), rarity]));
}
export const METADATA = {
    seasonId: "u256", fightId: "u256", fighterId: "u256", opponentId: "u256", sponsor: "text", relicIndex: "int", fightTimestamp: "int",
    mediaUri: "text", mediaType: "int", category: "int", moveType: "text", moveName: "text", tags: "u256",
    intent: "int", effectVector: "int", targetZone: "int", power: "int", speed: "int", control: "int", risk: "int", complexity: "int", versatility: "int",
    comboFlags: "int", linkableToTags: "u256", requiresTagsBefore: "u256", rarity: "int", relicType: "text", style: "text", weightClass: "text",
};
export function relicDefinitionId(key) {
    const legacy = hash.computePoseidonHashOnElements([...[key.seasonId, key.fightId, key.fighterId, key.opponentId].flatMap(limbs), key.relicIndex]);
    return registeredDefinitionId(BigInt(legacy), key.rarity);
}
const definition = (d) => [...limbs(relicDefinitionId(d)),
    ...Object.keys(METADATA).flatMap((k) => { const v = d[k]; return typeof v === "bigint" ? limbs(v) : [typeof v === "string" ? (v ? shortString.encodeShortString(v) : 0) : v]; }),
    ...text(d.eventName), ...text(d.tokenUri), d.firstEdition, d.maxEditions];
export const curatorMethods = (d) => [[d.relic, "register_definitions"]];
export const registerDefinitions = (relic, definitions) => call(relic, "register_definitions", [definitions.length, ...definitions.flatMap(definition)]);
