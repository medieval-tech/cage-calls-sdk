export type Noun = readonly [one: string, many: string];
export type LeagueLook = {
    color: string;
    match: Noun;
    prize: Noun;
};
export declare const CAGECALLS_LOOK: LeagueLook;
export declare function leagueLook(details: string): LeagueLook;
export declare function leagueDetails(look: Partial<LeagueLook>): string;
