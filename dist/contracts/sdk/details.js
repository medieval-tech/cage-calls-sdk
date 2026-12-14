const WORD = /^(?=.{1,12}$)\p{L}+([ -]\p{L}+)*$/u;
const isNoun = (v) => Array.isArray(v) && v.length === 2 && v.every((w) => typeof w === "string" && WORD.test(w) && w === w.toLowerCase());
const VALID = {
    color: (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v),
    match: isNoun,
    prize: isNoun,
};
export const CAGECALLS_LOOK = { color: "#e01e1e", match: ["match", "matches"], prize: ["prize", "prizes"] };
const entries = (fields) => Object.entries(fields).filter(([, v]) => v !== undefined);
const valid = ([key, value]) => Object.hasOwn(VALID, key) && VALID[key](value);
export function leagueLook(details) {
    let fields;
    try {
        fields = JSON.parse(details);
    }
    catch {
        return CAGECALLS_LOOK;
    }
    return { ...CAGECALLS_LOOK, ...Object.fromEntries(entries(Object(fields)).filter(valid)) };
}
export function leagueDetails(look) {
    const bad = entries(look).find((e) => !valid(e));
    if (bad)
        throw new Error(`league details: ${bad[0]} is not valid`);
    return JSON.stringify(look);
}
