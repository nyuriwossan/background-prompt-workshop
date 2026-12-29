// dictionary/stills/ の辞書から、画面で使う項目だけを抜き出して app/lib/stills/dictionary.json を作る。
// 使い方: node scripts/build-stills-data.mjs [--check]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => JSON.parse(readFileSync(join(root, "dictionary/stills", name), "utf8"));
const worlds = read("worlds.json").worlds, f = read("facilities.json"), o = read("objects.json"), presets = read("presets.json").presets, rules = read("world-rules.json");
const clean = (x) => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined && v !== false && !(Array.isArray(v) && !v.length)));

export const data = {
  worlds: worlds.map((w) => clean({ id: w.id, short: w.short, ja: w.ja, en: w.en, tag: w.tag, parent: w.parent, allow: w.allow, subKeys: w.subKeys, strictMagic: w.strictMagic })),
  facilityCategories: f.categories,
  facilities: f.facilities.map((x) => clean({ id: x.id, ja: x.ja, short: x.short, kw: [x.yomi, ...x.alias].join(" "), en: x.en, category: x.category, space: x.space, weather: x.weather, daylight: x.daylight, opening: x.opening, worlds: x.worlds, seasonLock: x.seasonLock, timeHint: x.timeHint })),
  objectCategories: o.categories,
  objects: o.objects.map((x) => clean({ id: x.id, ja: x.ja, en: x.en, tag: x.tag, category: x.category, ctx: x.ctx, flags: x.flags })),
  presets: presets.map((p) => ({ f: p.facilityId, w: p.worldId, basic: p.basic, recommended: p.recommended, special: p.special })),
  rules: { worldGroups: rules.worldGroups, avoid: rules.avoid, substitutions: rules.substitutions },
};
const text = `${JSON.stringify(data)}\n`, out = join(root, "app/lib/stills/dictionary.json");
if (process.argv.includes("--check")) {
  if (readFileSync(out, "utf8") !== text) { console.error("dictionary.json が古い。node scripts/build-stills-data.mjs を実行してください"); process.exit(1); }
  console.log("dictionary.json は辞書と一致しています");
} else { writeFileSync(out, text); console.log(`${(text.length / 1024).toFixed(0)}KB`); }
