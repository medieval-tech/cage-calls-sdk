import { type Call, type Outcome } from "./calls.ts";
import type { Prize } from "./replay.ts";
export declare const AMMA_LEAGUE = 1;
export declare const leagueOf: (match: string | bigint) => number;
export declare const RARITIES: readonly {
    name: string;
    stored: readonly number[];
    cards: number;
    share: number;
}[];
export declare function ammaMix(winners: number): number[];
export type Artwork = {
    rarity: number;
    definitionId: bigint;
};
export declare function ammaPrizes(relic: string, winners: number, artworks: readonly Artwork[]): Prize[];
export declare const ammaOutcomes: (a: {
    participantId: bigint;
    label: string;
}, b: typeof a) => Outcome[];
export declare function registeredDefinitionId(legacy: bigint, rarity: number): bigint;
export declare const METADATA: {
    readonly seasonId: "u256";
    readonly fightId: "u256";
    readonly fighterId: "u256";
    readonly opponentId: "u256";
    readonly sponsor: "text";
    readonly relicIndex: "int";
    readonly fightTimestamp: "int";
    readonly mediaUri: "text";
    readonly mediaType: "int";
    readonly category: "int";
    readonly moveType: "text";
    readonly moveName: "text";
    readonly tags: "u256";
    readonly intent: "int";
    readonly effectVector: "int";
    readonly targetZone: "int";
    readonly power: "int";
    readonly speed: "int";
    readonly control: "int";
    readonly risk: "int";
    readonly complexity: "int";
    readonly versatility: "int";
    readonly comboFlags: "int";
    readonly linkableToTags: "u256";
    readonly requiresTagsBefore: "u256";
    readonly rarity: "int";
    readonly relicType: "text";
    readonly style: "text";
    readonly weightClass: "text";
};
type Field = {
    u256: bigint;
    int: number;
    text: string;
};
export type RelicMetadata = {
    [K in keyof typeof METADATA]: Field[(typeof METADATA)[K]];
};
export type RelicDefinition = RelicMetadata & {
    eventName: string;
    tokenUri: string;
    firstEdition: number;
    maxEditions: number;
};
export type RelicDefinitionKey = Pick<RelicMetadata, "seasonId" | "fightId" | "fighterId" | "opponentId" | "relicIndex" | "rarity">;
export declare function relicDefinitionId(key: RelicDefinitionKey): bigint;
export declare const curatorMethods: (d: {
    relic: string;
}) => [string, string][];
export declare const registerDefinitions: (relic: string, definitions: readonly RelicDefinition[]) => Call;
export {};
