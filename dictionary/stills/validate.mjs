// 使い方: node dictionary/stills/validate.mjs [既存リポジトリのパス]   （検査自体の検査: --self-test）
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TIERS, createResolver, applyDiff } from "./resolve-preset.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const read = (f) => JSON.parse(readFileSync(join(root, f), "utf8")); // 1. JSON構文（壊れていればここで止まる）
const load = () => ({ worlds: read("worlds.json").worlds, facilities: read("facilities.json").facilities, facilityCats: read("facilities.json").categories, objects: read("objects.json").objects, objectCats: read("objects.json").categories, presets: read("presets.json").presets, rules: read("world-rules.json"), print: read("build-fingerprint.json") });

const WEATHER_TIME = /\b(sunlit|sunny|moonlit|dawn|dusk|night|nighttime|sunset|sunrise|morning|noon|rain|rainy|raining|snowing|foggy|misty|fog|mist|stormy|starry|daylight|sunlight|midnight|twilight|overcast|windswept)\b/i;
const SNOW = /\bsnow(y|-covered|-capped)?\b/i;
const PEOPLE = /\b(person|people|crowd|girl|boy|man|woman|men|women|child|human|humans|figure)\b/i;
const STYLE = /\b(anime|masterpiece|best quality|photorealistic|cinematic|illustration|8k|close-up|wide shot|bokeh|lora)\b/i;
const NEGATION = /\b(no|without|not)\b/i;
const OR = /\bor\b/i;
const SPACES = ["indoor", "outdoor", "semi_outdoor", "underground", "underwater", "aerial", "space", "otherworld"];
// 人の形をした物を「基本」に置いてよい施設（その物が施設の決め手になるもの）
const PERSON_OK = { department_store_floor: ["mannequin_torso"], tailor_shop: ["mannequin_torso"], buddhist_temple_hall: ["buddha_statue"], oracle_shrine: ["deity_statue"], android_repair_shop: ["maintenance_robot"], robot_factory: ["maintenance_robot"] };
const OUTDOOR_ONLY = ["street_lamp", "utility_pole", "gas_lamp", "traffic_light", "crosswalk_markings", "skyscrapers", "low_houses", "torii_gate", "swing_set", "post_box", "street_trees", "pine_tree", "cherry_tree", "overhead_power_lines", "fire_hydrant", "castle_walls", "dirt_farm_path"];
const OUTDOOR_OK = { station_concourse: ["gas_lamp"], ferris_wheel_gondola_interior: ["skyscrapers"], executive_office: ["skyscrapers"] };
const DRY_ONLY = ["wooden_floorboards", "fluorescent_light", "blackboard", "school_desk", "pine_tree", "concrete_wall", "stone_wall", "pipes_and_valves", "emergency_light", "vine_overgrowth"];

export function validate(d, legacy) {
  const E = [], add = (rule, msg) => E.push(`[${rule}] ${msg}`);
  const dup = (a) => [...new Set(a.filter((x, i) => a.indexOf(x) !== i))];
  const W = new Map(d.worlds.map((x) => [x.id, x])), F = new Map(d.facilities.map((x) => [x.id, x])), O = new Map(d.objects.map((x) => [x.id, x]));
  // 2. ID一意性・形式 / 日本語名と英語の重複
  for (const [k, list] of Object.entries({ 世界観: d.worlds, 施設: d.facilities, 配置物: d.objects, プリセット: d.presets })) {
    for (const x of dup(list.map((i) => i.id))) add("ID一意性", `${k}: ${x}`);
    for (const i of list) if (!/^[a-z][a-z0-9_]*$/.test(i.id)) add("ID形式", `${k}: ${i.id}`);
    if (k !== "プリセット") for (const f of ["ja", "en"]) for (const x of dup(list.map((i) => i[f]))) add("名前の重複", `${k}.${f}: ${x}`);
  }
  // 3. 配列内の重複
  for (const f of d.facilities) { if (dup(f.worlds).length) add("配列内重複", `${f.id}.worlds`); if (dup(f.alias).length) add("配列内重複", `${f.id}.alias`); }
  for (const o of d.objects) if (dup(o.ctx).length) add("配列内重複", `${o.id}.ctx`);
  // 4. 参照先
  const cats = new Set(d.facilityCats.map((c) => c.id)), ocats = new Set(d.objectCats.map((c) => c.id));
  for (const f of d.facilities) { for (const w of f.worlds) if (!W.has(w)) add("参照", `${f.id} → 世界観 ${w}`); if (!cats.has(f.category)) add("参照", `${f.id} → 分類 ${f.category}`); if (f.variantOf && !F.has(f.variantOf)) add("参照", `${f.id} → 共通施設 ${f.variantOf}`); if (!f.worlds.length) add("参照", `${f.id} の対応世界観が空`); }
  for (const o of d.objects) if (!ocats.has(o.category)) add("参照", `${o.id} → 分類 ${o.category}`);
  for (const p of d.presets) { if (!F.has(p.facilityId)) add("参照", `${p.id} → 施設`); if (p.worldId && !W.has(p.worldId)) add("参照", `${p.id} → 世界観`); for (const t of TIERS) for (const o of p[t]) if (!O.has(o)) add("参照", `${p.id} → ${o}`); }
  for (const [a, m] of Object.entries(d.rules.substitutions)) for (const o of [a, ...Object.values(m)]) if (!O.has(o)) add("参照", `置き換え規則 ${a} → ${o}`);
  for (const [w, l] of Object.entries(d.rules.avoid)) { if (!W.has(w)) add("参照", `avoid ${w}`); for (const o of l) if (!O.has(o)) add("参照", `avoid ${w} → ${o}`); }
  if (E.some((e) => e.startsWith("[参照]"))) return { errors: E, stats: {} };
  // 5. 基本プリセットの完全性 / 6. プリセット内の重複
  const base = d.presets.filter((p) => !p.worldId), B = new Map(base.map((p) => [p.facilityId, p]));
  for (const f of d.facilities) { const n = base.filter((p) => p.facilityId === f.id).length; if (n !== 1) add("基本プリセット", `${f.id}: ${n}件`); else if (!B.get(f.id).basic.length || !B.get(f.id).recommended.length) add("基本プリセット", `${f.id}: 基本または推奨が空`); }
  if (base.length !== d.facilities.length || B.size !== base.length) return { errors: E, stats: {} };
  for (const p of d.presets) for (const x of dup(TIERS.flatMap((t) => p[t]))) add("プリセット内重複", `${p.id}: ${x}`);
  const { fits, resolve } = createResolver(d);
  // 7. 世界観と配置物 / 8. 施設と派生 / 13. 差分と完全形
  for (const p of d.presets.filter((x) => x.worldId)) {
    if (!F.get(p.facilityId).worlds.includes(p.worldId)) add("派生と施設", `${p.id}: 施設の対応世界観に無い`);
    for (const o of TIERS.flatMap((t) => p[t])) if (!fits(o, p.worldId)) add("世界観と配置物", `${p.id}: ${o}`);
    const full = applyDiff(B.get(p.facilityId), p.diff);
    for (const t of TIERS) if ([...full[t]].sort().join() !== [...p[t]].sort().join()) add("差分と完全形", `${p.id}.${t}`);
  }
  let listed = 0; const rows = [];
  for (const f of d.facilities) for (const w of d.worlds) {
    const r = resolve(f.id, w.id), all = TIERS.flatMap((t) => r[t]);
    rows.push(`${f.id}|${w.id}|${TIERS.map((t) => r[t].join(",")).join("/")}`);
    if (dup(all).length) add("解決後の重複", `${f.id}×${w.id}: ${dup(all)}`);
    for (const o of all) if (!fits(o, w.id)) add("世界観と配置物", `${f.id}×${w.id}: ${o}`);
    if (f.worlds.includes(w.id)) { listed += 1; if (r.basic.length < Math.min(2, B.get(f.id).basic.length)) add("世界観で施設が成立しない", `${f.id}×${w.id}: 基本が${r.basic.length}点`); else if (!r.curated && all.length * 2 < TIERS.flatMap((t) => B.get(f.id)[t]).length) add("世界観で施設が成立しない", `${f.id}×${w.id}: 配置物が半分も残らない`); }
  }
  const hash = createHash("sha256").update(rows.sort().join("\n")).digest("hex");
  if (hash !== d.print.resolvedHash) add("独立実装との照合", "生成スクリプトと解決結果が違う");
  // 9. 過剰な共通化
  const key = (p) => TIERS.map((t) => [...p[t]].sort().join()).join("/"), sets = new Map();
  for (const p of base) sets.set(key(p), [...(sets.get(key(p)) || []), p.facilityId]);
  for (const v of sets.values()) if (v.length > 1) add("過剰な共通化", v.join(" = "));
  // 10. 不要な語の混入
  for (const [k, list] of Object.entries({ 施設: d.facilities, 配置物: d.objects, 世界観: d.worlds })) for (const x of list) for (const s of [x.en, x.tag].filter(Boolean)) {
    if (WEATHER_TIME.test(s)) add("天気・時間帯の混入", `${k} ${x.id}: ${s}`);
    if (SNOW.test(s) && x.seasonLock !== "winter" && x.season !== "winter" && x.id !== "snow_capped_peaks") add("天気・時間帯の混入", `${k} ${x.id}: ${s}`);
    if (PEOPLE.test(s)) add("人物の混入", `${k} ${x.id}: ${s}`);
    if (STYLE.test(s)) add("画風・画角の混入", `${k} ${x.id}: ${s}`);
    if (NEGATION.test(s)) add("否定文の混入", `${k} ${x.id}: ${s}`);
    if (OR.test(s)) add("「AまたはB」の混入", `${k} ${x.id}: ${s}`);
  }
  // 11. 空間属性と天気・自然光・配置物
  for (const f of d.facilities) {
    if (!SPACES.includes(f.space)) add("空間属性", `${f.id}: ${f.space}`);
    const outside = ["outdoor", "semi_outdoor", "aerial"].includes(f.space);
    if (!outside && f.weather === "direct") add("空間属性", `${f.id}: 屋外でないのに天気が直接届く`);
    if (["underground", "underwater", "space"].includes(f.space) && f.weather !== "none") add("空間属性", `${f.id}: 天気の指定が残っている`);
    if (["underground", "space"].includes(f.space) && f.daylight !== "none") add("空間属性", `${f.id}: 自然光の指定が残っている`);
    if (f.space === "indoor" && (f.opening === "none") !== (f.daylight === "none")) add("空間属性", `${f.id}: 窓と自然光が食い違う`);
    if (f.space === "indoor" && f.opening === "none" && f.weather !== "none") add("空間属性", `${f.id}: 窓が無いのに天気がある`);
  }
  const check = (id, f, r) => { for (const t of TIERS) for (const o of r[t]) {
    const flags = O.get(o).flags || [];
    if (f.opening === "none" && flags.includes("needs_window")) add("窓の無い施設に窓", `${id}: ${o}`);
    if (["indoor", "underground", "space"].includes(f.space) && OUTDOOR_ONLY.includes(o) && !OUTDOOR_OK[f.id]?.includes(o)) add("屋内に屋外の物", `${id}: ${o}`);
    if (f.space === "underwater" && f.opening === "open" && DRY_ONLY.includes(o)) add("水中に陸の物", `${id}: ${o}`);
    if (t === "basic" && flags.includes("person_like") && !PERSON_OK[f.id]?.includes(o)) add("人の形の物が基本にある", `${id}: ${o}`);
  } };
  for (const f of d.facilities) { check(f.id, f, B.get(f.id)); for (const w of f.worlds) check(`${f.id}×${w}`, f, resolve(f.id, w)); }
  // 12. 既存IDの維持
  if (legacy) {
    const mine = new Set(d.facilities.map((f) => f.legacyId).filter(Boolean));
    for (const id of legacy.stages) { if (!mine.has(id)) add("既存ID", `舞台 ${id} が無い`); else if (d.facilities.find((f) => f.legacyId === id).id !== id) add("既存ID", `舞台 ${id} が改名されている`); }
    for (const id of mine) if (!legacy.stages.includes(id)) add("既存ID", `存在しない舞台 ${id}`);
    for (const o of d.objects) if (o.legacyId && !legacy.structures.includes(o.legacyId)) add("既存ID", `存在しない構成物 ${o.legacyId}`);
    for (const w of d.worlds) { if (w.legacyWorldType && !legacy.worlds.includes(w.legacyWorldType)) add("既存ID", `世界観 ${w.legacyWorldType}`); if (w.legacyEra && !legacy.eras.includes(w.legacyEra)) add("既存ID", `時代 ${w.legacyEra}`); }
  }
  // 14. タイトルの長さ（最長の「（晴れ・夜明け）」8字を足して20字以内）
  for (const f of d.facilities) if ([...(f.short || f.ja)].length > 12) add("タイトル20字", `${f.id}: ${f.short || f.ja}`);
  const basics = new Set(base.map((p) => [...p.basic].sort().join()));
  return { errors: E, stats: { 世界観: d.worlds.length, 施設: d.facilities.length, 配置物: d.objects.length, 基本プリセット: base.length, 手作りの派生: d.presets.length - base.length, 異なる配置物セット: sets.size, 異なる基本セット: basics.size, 検査した全組み合わせ: rows.length, うち対応世界観: listed, 使われている配置物: new Set(d.presets.flatMap((p) => TIERS.flatMap((t) => p[t]))).size } };
}

const args = process.argv.slice(2), repo = args.find((a) => !a.startsWith("--"));
let legacy = null;
if (repo && existsSync(join(repo, "app/lib/background-data.ts"))) {
  const { sceneData: s } = await import(pathToFileURL(join(repo, "app/lib/background-data.ts")).href);
  const ids = (l) => l.map((x) => x.id).filter(Boolean);
  legacy = { stages: ids(s.stages), worlds: ids(s.worlds), eras: ids(s.eras), structures: [...ids(s.landmarks), ...ids(s.secondary), ...ids(s.accents)] };
}
if (args.includes("--self-test")) {
  const faults = {
    "ID一意性": (d) => d.objects.push({ ...d.objects[0] }),
    "配列内重複": (d) => d.facilities[0].worlds.push(d.facilities[0].worlds[0]),
    "参照": (d) => d.presets[0].basic.push("nothing_here"),
    "基本プリセット": (d) => d.presets.splice(0, 1),
    "プリセット内重複": (d) => d.presets[0].special.push(d.presets[0].basic[0]),
    "世界観と配置物": (d) => d.presets.find((p) => p.id === "preset_tatami_room__edo_townspeople").basic.push("refrigerator"),
    "派生と施設": (d) => { const f = d.facilities.find((x) => x.id === "tatami_room"); f.worlds = f.worlds.filter((w) => w !== "edo_townspeople"); },
    "過剰な共通化": (d) => { const a = d.presets[0], b = d.presets[1]; for (const t of TIERS) b[t] = [...a[t]]; },
    "天気・時間帯の混入": (d) => { d.facilities[0].en = "a sunlit room"; },
    "人物の混入": (d) => { d.objects[0].en = "a crowd of people"; },
    "画風・画角の混入": (d) => { d.objects[0].en = "an anime poster"; },
    "空間属性": (d) => { d.facilities.find((f) => f.id === "deep_sea").weather = "direct"; },
    "窓の無い施設に窓": (d) => d.presets.find((p) => p.facilityId === "server_room").basic.push("large_windows"),
    "既存ID": (d) => { delete d.facilities.find((f) => f.id === "bedroom").legacyId; },
    "差分と完全形": (d) => d.presets.find((p) => p.worldId).diff.add.pop(),
    "独立実装との照合": (d) => { d.rules.substitutions.refrigerator.jp = "tansu_chest"; },
    "タイトル20字": (d) => { d.facilities[0].ja = "とても長い名前の施設でタイトルに収まらない"; },
    "世界観で施設が成立しない": (d) => d.facilities.find((f) => f.id === "ice_rink").worlds.push("heian_aristocratic"),
  };
  let bad = 0;
  for (const [rule, inject] of Object.entries(faults)) { const d = load(); inject(d); const hit = validate(d, legacy).errors.some((e) => e.startsWith(`[${rule}]`)); if (!hit) bad += 1; console.log(`${hit ? "検出" : "見逃し"}  ${rule}`); }
  console.log(`わざと入れた誤り ${Object.keys(faults).length}種類中 ${Object.keys(faults).length - bad}種類を検出`); process.exit(bad ? 1 : 0);
}
const { errors, stats } = validate(load(), legacy);
console.log(JSON.stringify(stats, null, 1)); console.log(legacy ? "既存IDとの照合: 実施" : "既存IDとの照合: 未実施（リポジトリのパスを渡してください）");
console.log(`エラー ${errors.length}件`); errors.slice(0, 80).forEach((e) => console.log(e)); process.exit(errors.length ? 1 : 0);
