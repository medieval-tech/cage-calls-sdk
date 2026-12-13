import { hash } from "starknet";
export const limbs = (value) => [value & ((1n << 128n) - 1n), value >> 128n];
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
