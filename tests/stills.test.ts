import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createDefaultTarget } from "../app/lib/background-data.ts";
import type { TargetSettings } from "../app/lib/background-data.ts";
import { migrateState, parseImportedJson } from "../app/lib/state-utils.ts";
import { createCatalog } from "../app/lib/stills/catalog.ts";
import { objectsOf, planCombinations } from "../app/lib/stills/combine.ts";
import { composeStill, fixedPart } from "../app/lib/stills/compose.ts";
import { environmentOf, WINDOW_OBJECTS, SKYLIGHT_OBJECTS, TRANSLUCENT_OBJECTS } from "../app/lib/stills/opening.ts";
import * as store from "../app/lib/stills/store.ts";
import { buildTitles, TITLE_LIMIT } from "../app/lib/stills/title.ts";
import { TIERS } from "../app/lib/stills/types.ts";
import type { Dictionary, StillItem, StillsState, Tiers } from "../app/lib/stills/types.ts";
import { createResolver } from "../dictionary/stills/resolve-preset.mjs";
import { snapshotExisting } from "./snapshot-existing.ts";

const json = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const dictionary: Dictionary = json("../app/lib/stills/dictionary.json");
const catalog = createCatalog(dictionary);
const ALL_WEATHER = ["", "clear", "cloudy", "rain", "snow", "storm"], ALL_TIMES = ["", "dawn", "morning", "day", "sunset", "dusk", "night"];
let seq = 0;
const item = (facilityId: string, extra: Partial<StillItem> = {}): StillItem => ({ uid: `t${(seq += 1)}`, facilityId, name: "", active: true, objects: null, opening: "auto", ...extra });
const make = (items: StillItem[], extra: Partial<StillsState> = {}): StillsState => ({ ...store.createDefaultStills(), items, ...extra });
const target = (extra: Partial<TargetSettings>): TargetSettings => ({ ...createDefaultTarget(), ...extra });
const TARGETS: [string, TargetSettings][] = [["generic", target({ platform: "generic" })], ["tsubaki", target({ platform: "pixai", pixaiModel: "tsubaki" })], ["tsubaki-pro", target({ platform: "pixai", pixaiModel: "tsubaki", tsubakiProMode: true })], ["pixai-tag", target({ platform: "pixai", pixaiModel: "tag" })], ["novelai", target({ platform: "novelai" })]];
const prompts = (s: StillsState) => planCombinations(s, catalog).groups.flatMap((g) => g.combinations.filter((c) => !c.excluded).map((c) => ({ c, g, ...composeStill(c, g, s, catalog) })));
const WEATHER_WORDS = /\b(rain|snow|snowing|storm|overcast|clear sky|clear skies|the sky)\b/i;
const NATURAL_LIGHT = /\b(daylight|morning light|evening light|early light|gray light|blue light|outside|dawn|morning|sunset|dusk|daytime|night)\b/i;

/* 既存2モード */
test("既存2モードの出力・保存・移行は、着手前と1文字も変わらない", () => {
  const before = json("./fixtures/v2.5-output-hashes.json"), now = snapshotExisting();
  assert.equal(Object.keys(now).length, 920);
  assert.deepEqual(now, before);
});

/* 辞書 */
test("アプリ用の辞書は、参照が全部つながり、IDが重ならない", () => {
  for (const list of [dictionary.worlds, dictionary.facilities, dictionary.objects]) assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  assert.deepEqual([dictionary.worlds.length, dictionary.facilities.length, dictionary.objects.length], [50, 620, 1209]);
  const categories = new Set(dictionary.facilityCategories.map((x) => x.id)), objectCategories = new Set(dictionary.objectCategories.map((x) => x.id));
  for (const f of dictionary.facilities) { assert.ok(categories.has(f.category), f.id); for (const w of f.worlds) assert.ok(catalog.worlds.has(w), `${f.id} ${w}`); }
  for (const o of dictionary.objects) assert.ok(objectCategories.has(o.category), o.id);
  for (const p of dictionary.presets) { assert.ok(catalog.facilities.has(p.f)); for (const t of TIERS) for (const o of p[t]) assert.ok(catalog.objects.has(o), `${p.f} ${o}`); }
  for (const id of [...WINDOW_OBJECTS, ...SKYLIGHT_OBJECTS, ...TRANSLUCENT_OBJECTS]) assert.ok(catalog.objects.has(id), id);
});

test("施設×世界観の配置物は、Phase 1の参照実装と全件一致する（31,000通り）", () => {
  const read = (n: string) => json(`../dictionary/stills/${n}.json`);
  const reference: { resolve: (f: string, w: string | null) => Tiers } = createResolver({ worlds: read("worlds").worlds, objects: read("objects").objects, presets: read("presets").presets, rules: read("world-rules") }) as never;
  let n = 0;
  for (const f of dictionary.facilities) for (const w of [null, ...dictionary.worlds.map((x) => x.id)]) {
    const a = catalog.resolve(f.id, w), b = reference.resolve(f.id, w);
    for (const t of TIERS) assert.deepEqual(a[t], b[t], `${f.id} ${w} ${t}`);
    n += 1;
  }
  assert.equal(n, 620 * 51);
});

test("世界観に合わない配置物は、置き換えるか外す", () => {
  assert.equal(catalog.fits("refrigerator", "edo_townspeople"), false);
  const edo = catalog.resolve("kitchen", "edo_townspeople");
  for (const t of TIERS) for (const o of edo[t]) assert.ok(catalog.fits(o, "edo_townspeople"), o);
  assert.notDeepEqual(edo.basic, catalog.resolve("kitchen", null).basic);
});

/* 組み合わせ */
test("組み合わせの数は 施設×天気×時間帯。指定なしは1条件として数える", () => {
  const count = (weather: string[], times: string[], n = 3) => planCombinations(make(["residential_street", "urban_park", "rooftop"].slice(0, n).map((f) => item(f)), { weather, times }), catalog);
  assert.equal(count([], []).total, 3);
  assert.equal(count([""], [""]).total, 3);
  assert.equal(count(["clear", "rain"], ["day", "sunset", "night"]).total, 18);
  assert.equal(count(["", "clear", "rain"], ["day"]).total, 9);
  assert.equal(count(ALL_WEATHER, ALL_TIMES, 1).total, 42);
  assert.equal(planCombinations(make([]), catalog).total, 0);
});

test("屋内で窓がない施設は、天気・時間帯の違いを1件にまとめ、理由を示す", () => {
  const [g] = planCombinations(make([item("live_house")], { weather: ["clear", "rain"], times: ["day", "night"] }), catalog).groups;
  assert.equal(g.combinations.length, 1);
  assert.equal(g.combinations[0].mergedFrom, 4);
  assert.match(g.mergeNote, /窓がない.*4件を1件/);
});

test("候補 = 生成 + 統合 + 除外 がいつも成り立ち、1件ずつ・施設ごとに外せる", () => {
  let s = make([item("live_house"), item("coral_reef"), item("residential_street"), item("cloud_sea_terrace"), item("deep_sea"), item("spaceship_cabin")], { weather: ALL_WEATHER, times: ALL_TIMES });
  const check = () => { const p = planCombinations(s, catalog); assert.equal(p.candidates, p.total + p.merged + p.excluded); return p; };
  const first = check();
  assert.deepEqual(first.groups.map((g) => g.combinations.length), [1, 4, 42, 7, 1, 1]);
  const street = first.groups[2];
  s = store.setExcluded(s, [street.combinations[5].key], true);
  assert.equal(check().total, first.total - 1);
  s = store.setExcluded(s, street.combinations.map((c) => c.key), true);
  assert.equal(check().total, first.total - 42);
  assert.equal(prompts(s).filter((x) => x.g.item.uid === street.item.uid).length, 0);
  s = store.setExcluded(s, street.combinations.map((c) => c.key), false);
  assert.equal(check().total, first.total);
});

/* 窓・開口部 */
test("窓のない施設には、天気も自然光も出ない（全施設×全世界観×全生成先）", () => {
  for (const f of dictionary.facilities.filter((x) => x.daylight === "none" && x.weather === "none")) for (const w of [null, ...f.worlds]) {
    const s = make([item(f.id)], { worldId: w, weather: ALL_WEATHER, times: ALL_TIMES }), plan = planCombinations(s, catalog);
    assert.equal(plan.total, 1, `${f.id} ${w}`);
    for (const [, t] of TARGETS) {
      const state = { ...s, target: t }, g = plan.groups[0], text = composeStill(g.combinations[0], g, state, catalog).positive;
      const fixed = fixedPart(g, state, catalog);
      const rest = t.platform === "novelai" || t.pixaiModel === "tag" ? text.split(", ").slice(-1)[0] : text.replace(fixed.natural, "");
      if (t.pixaiModel !== "tag" && t.platform !== "novelai") { assert.doesNotMatch(rest, WEATHER_WORDS); assert.doesNotMatch(rest, NATURAL_LIGHT); }
      else assert.ok(fixed.tags.some((tag) => tag.includes(rest)), `${f.id} ${rest}`);
    }
  }
});

test("配置物で窓を足す・開口部を変えると、天気と光が実態に合わせて変わる", () => {
  const conditions = { weather: ["rain"], times: ["morning"] };
  const one = (extra: Partial<StillItem>, id = "live_house") => prompts(make([item(id, extra)], conditions))[0];
  assert.doesNotMatch(one({}).positive, WEATHER_WORDS);
  assert.match(one({ objects: ["large_windows"] }).positive, /rain visible outside the windows/i);
  assert.match(one({ opening: "window" }).positive, /a window\. It is morning, with rain visible outside the window/i);
  assert.match(one({ opening: "skylight" }).positive, /rain visible above the skylight/i);
  // もとは窓のある施設を「窓なし」にすると、どちらも消える
  assert.match(one({}, "kitchen").positive, /rain/);
  const closed = one({ opening: "none", objects: ["refrigerator"] }, "kitchen");
  assert.doesNotMatch(closed.positive, WEATHER_WORDS); assert.doesNotMatch(closed.positive, NATURAL_LIGHT);
  // 光だけ通す物は、時間帯だけ反映する
  const glass = one({ objects: ["stained_glass_window"] });
  assert.doesNotMatch(glass.positive, WEATHER_WORDS); assert.match(glass.positive, /morning light coming through the stained glass/);
  assert.deepEqual([glass.c.weather, glass.c.time], ["", "morning"]);
});

test("「窓なし」と窓の配置物が食い違うときは、黙って消さずに知らせる", () => {
  const f = catalog.facilities.get("live_house")!, e = environmentOf(f, { opening: "none" }, ["large_windows"], catalog);
  assert.deepEqual(e.conflicts, ["large_windows"]);
  assert.match(e.notices[0], /大きな窓/);
  assert.equal(e.weather, true);
});

test("屋根のある半屋外では、中に雨が降るとは書かない", () => {
  for (const f of dictionary.facilities.filter((x) => x.space === "semi_outdoor")) for (const x of prompts(make([item(f.id)], { weather: ["rain", "storm", "snow"], times: ["", "night"] }))) assert.match(x.positive, /outside/, f.id);
});

/* 英文 */
test("選んだ配置物は、短縮版にも詳細版にも全部入る（全施設の基本＋推奨＋特殊）", () => {
  for (const f of dictionary.facilities) {
    const r = catalog.resolve(f.id, null), objects = [...new Set(TIERS.flatMap((t) => r[t]))];
    for (const outputStyle of ["short", "detailed"] as const) for (const [name, t] of TARGETS) {
      const [x] = prompts(make([item(f.id, { objects })], { target: t, outputStyle })), tags = name === "pixai-tag" || name === "novelai";
      const parts = tags ? new Set(x.positive.toLowerCase().split(", ")) : null;
      for (const id of objects) {
        const o = catalog.objects.get(id)!;
        if (parts) for (const tag of o.tag.toLowerCase().split(", ")) assert.ok(parts.has(tag), `${f.id} ${id} ${name} ${outputStyle}`);
        else assert.ok(x.positive.includes(o.en), `${f.id} ${id} ${name} ${outputStyle}`);
      }
    }
  }
});

test("短縮版は、詳細版より短い", () => {
  for (const f of dictionary.facilities) {
    const s = make([item(f.id)], { weather: ["rain"], times: ["sunset"], perspective: "wide" });
    assert.ok(prompts({ ...s, outputStyle: "short" })[0].positive.length < prompts(s)[0].positive.length, f.id);
  }
});

test("同じ施設の全バリエーションで、施設・世界観・配置物・視点の部分は変わらない", () => {
  for (const [name, t] of TARGETS) for (const outputStyle of ["short", "detailed"] as const) {
    const s = make([item("kitchen"), item("residential_street")], { worldId: "edo_townspeople", weather: ALL_WEATHER, times: ALL_TIMES, perspective: "low_angle", target: t, outputStyle });
    for (const g of planCombinations(s, catalog).groups) {
      const fixed = fixedPart(g, s, catalog), head = name === "pixai-tag" || name === "novelai" ? null : fixed.natural;
      const all = g.combinations.map((c) => composeStill(c, g, s, catalog).positive);
      assert.equal(new Set(all).size, all.length, `${name}：同じ英文が別の件として出ている`);
      if (head) assert.ok(all.every((p) => p.toLowerCase().startsWith(head.toLowerCase())));
      else assert.ok(all.every((p) => p.startsWith(all[0])));
    }
  }
});

test("どの生成先でも人物なし。ネガティブ欄が使えないときは本文で指定する", () => {
  for (const [name, t] of TARGETS) for (const outputStyle of ["short", "detailed"] as const) for (const negativeEnabled of [true, false]) for (const f of ["residential_street", "live_house"]) {
    const [x] = prompts(make([item(f)], { target: { ...t, negativeEnabled, negativeItems: ["text"] }, outputStyle }));
    if (name === "pixai-tag" || name === "novelai") assert.match(x.positive, /^no humans, scenery/);
    else if (x.negative) assert.doesNotMatch(x.positive, /people/); else assert.match(x.positive, /no people/);
    if (x.negative) assert.match(x.negative, /^people/);
    assert.equal(Boolean(x.negative), negativeEnabled && !["generic", "tsubaki"].includes(name));
    assert.doesNotMatch(x.positive, /\b(1girl|1boy|character|man|woman)\b/i);
  }
});

test("英文に、空の項目・二重の句読点・日本語・undefined が混ざらない（全施設×条件×生成先）", () => {
  for (const [, t] of TARGETS) for (const outputStyle of ["short", "detailed"] as const) for (const f of dictionary.facilities)
    for (const x of prompts(make([item(f.id)], { target: t, outputStyle, weather: ["", "clear", "storm"], times: ["", "dawn", "night"], perspective: "high_angle", worldId: f.worlds[0] || null }))) {
      assert.doesNotMatch(x.positive, /undefined|null|,\s*,|\.\.|;\s*[.;]|\s{2}|[ぁ-んァ-ヶ一-龠]|^[,;. ]/, `${f.id}: ${x.positive}`);
    }
});

/* タイトル */
test("自動のタイトルは、全施設×全条件で20字以内・重複なし", () => {
  const s = make(dictionary.facilities.map((f) => item(f.id)), { weather: ALL_WEATHER, times: ALL_TIMES }), plan = planCombinations(s, catalog), titles = buildTitles(plan, {});
  assert.equal(titles.size, plan.total);
  assert.ok(plan.total > 15000);
  for (const t of titles.values()) assert.ok(t.valid && t.text.length <= TITLE_LIMIT && t.text.length > 0, t.text);
  assert.equal(new Set([...titles.values()].map((t) => t.text)).size, titles.size);
});

test("長い名前は施設名だけを縮め、天気・時間帯を残す。複製は番号がそろう", () => {
  const long = item("residential_street", { name: "とても長い名前を付けた古い住宅街の路地裏" }), twin = item("residential_street", { name: long.name });
  const plan = planCombinations(make([long, twin], { weather: ["storm"], times: ["sunset", "night"] }), catalog), t = [...buildTitles(plan, {}).values()];
  assert.ok(t.every((x) => x.valid && x.shortened && x.length <= 20 && /（嵐・(夕方|夜)）$/.test(x.text)));
  assert.match(t[2].text, /2（嵐・夕方）$/); assert.match(t[3].text, /2（嵐・夜）$/);
  const emoji = planCombinations(make([item("urban_park", { name: "🌸🌸🌸🌸🌸🌸🌸🌸🌸🌸🌸🌸" })], { weather: ["rain"], times: ["day"] }), catalog);
  const [e] = [...buildTitles(emoji, {}).values()];
  assert.ok(e.length <= 20 && e.text.isWellFormed());
});

test("手で直したタイトルは変えず、20字超過と重複を区別して知らせる", () => {
  const plan = planCombinations(make([item("urban_park")], { weather: ["clear", "rain", "snow", "storm"], times: ["day"] }), catalog), keys = plan.groups[0].combinations.map((c) => c.key);
  const long = "二十字を超えてしまうとても長い公園のタイトルです";
  const t = buildTitles(plan, { [keys[0]]: long, [keys[1]]: "公園Ａ", [keys[2]]: "公園A" });
  assert.deepEqual([t.get(keys[0])!.text, t.get(keys[0])!.status, t.get(keys[0])!.valid], [long, ["too_long"], false]);
  assert.deepEqual([t.get(keys[1])!.status, t.get(keys[2])!.status], [["duplicate"], ["duplicate"]]);
  assert.ok(t.get(keys[3])!.valid);
  // 自動のタイトルは、手で付けた名前とぶつかったら自分のほうを変える
  const auto = buildTitles(plan, { [keys[0]]: buildTitles(plan, {}).get(keys[1])!.text });
  assert.ok(auto.get(keys[0])!.valid && auto.get(keys[1])!.valid && auto.get(keys[0])!.text !== auto.get(keys[1])!.text);
});

/* 施設ごとの設定 */
test("施設ごとの設定は独立し、選択を外しても残る。複製・名前の変更ができる", () => {
  let s = store.toggleFacility(store.toggleFacility(store.createDefaultStills(), "live_house", true), "urban_park", true);
  const [a, b] = s.items.map((x) => x.uid);
  s = store.toggleObject(s, a, "large_windows", true, catalog);
  assert.ok(objectsOf(s.items[0], null, catalog).includes("large_windows"));
  assert.equal(s.items[1].objects, null);
  s = store.duplicateItem(s, a, catalog);
  assert.deepEqual(s.items.map((x) => x.uid), [a, "i3", b]);
  assert.equal(s.items[1].name, "ライブハウス2");
  s = store.toggleObject(s, "i3", "large_windows", false, catalog);
  assert.ok(s.items[0].objects!.includes("large_windows") && !s.items[1].objects!.includes("large_windows"));
  s = store.renameItem(s, "i3", "地下のライブハウス");
  const before = structuredClone(s.items);
  s = store.toggleFacility(store.toggleFacility(s, "live_house", false), "live_house", true);
  assert.deepEqual(s.items, before);
  assert.equal(planCombinations(store.setActive(s, a, false), catalog).total, 2);
  s = store.removeItem({ ...s, excluded: [`${a}||`, `${b}||`], titles: { [`${a}||`]: "x" } }, a);
  assert.deepEqual([s.items.length, s.excluded, s.titles], [2, [`${b}||`], {}]);
});

test("世界観を変えると、触っていない施設だけが新しい基本に変わる", () => {
  const edited = item("kitchen", { objects: ["refrigerator"] }), untouched = item("kitchen");
  assert.deepEqual(objectsOf(edited, "edo_townspeople", catalog), ["refrigerator"]);
  assert.ok(!objectsOf(untouched, "edo_townspeople", catalog).includes("refrigerator"));
});

/* 保存・JSON・CSV */
const full = () => make([item("live_house", { uid: "i1", name: "箱", objects: ["large_windows"], opening: "skylight" }), item("urban_park", { uid: "i2", active: false })], { worldId: "edo_townspeople", weather: ["", "rain"], times: ["night"], perspective: "wide", excluded: ["i1|rain|night"], titles: { "i1||night": "手で付けた名前" }, target: target({ platform: "pixai", pixaiModel: "tag", negativeItems: ["text"] }), outputStyle: "short" });

test("状態の全項目が、保存→復元とJSONの書き出し→読み込みで元に戻る", () => {
  const s = full();
  assert.deepEqual(Object.keys(s).sort(), Object.keys(store.createDefaultStills()).sort());
  assert.deepEqual(store.restoreStills(JSON.parse(JSON.stringify(s)), catalog), { state: s, missing: [] });
  assert.deepEqual(store.importStills(JSON.parse(store.exportStills(s)), catalog), { state: s, missing: [] });
});

test("壊れたデータ・知らないIDは、その項目だけ外して知らせる", () => {
  for (const bad of [null, 1, "x", [], {}, { items: "x", weather: 3, titles: [] }, { items: [null, 5, {}] }]) assert.doesNotThrow(() => planCombinations(store.restoreStills(bad, catalog).state, catalog));
  const s = full(), r = store.restoreStills({ ...s, worldId: "nope", perspective: "nope", weather: ["rain", "nope"], items: [...s.items, { uid: "i1", facilityId: "urban_park" }, { uid: "i9", facilityId: "nope" }, { uid: "a|b", facilityId: "urban_park", objects: ["nope2", "bench"], opening: "window" }] }, catalog);
  assert.deepEqual(r.missing.sort(), ["nope", "nope", "nope2"]);
  assert.deepEqual([r.state.worldId, r.state.perspective, r.state.weather], [null, "", ["rain"]]);
  assert.equal(new Set(r.state.items.map((x) => x.uid)).size, 4);
  assert.deepEqual([r.state.items[3].objects, r.state.items[3].opening], [["bench"], "auto"]);
});

test("既存モードのJSONと取り違えない", () => {
  assert.throws(() => parseImportedJson(JSON.parse(store.exportStills(full()))));
  assert.throws(() => store.importStills({ version: 2, type: "background-design", design: {} }, catalog), /other-type/);
  assert.throws(() => store.importStills({ version: 9, type: store.STILLS_JSON_TYPE, state: {} }, catalog), /unsupported-version/);
  assert.equal(migrateState({ backgroundMode: "stills" }).backgroundMode, "scene");
});

test("CSVはExcelで開ける形で、数式として動く文字を無害にする", () => {
  const s = make([item("urban_park", { name: "=1+1" }), item("live_house", { name: 'かぎ"かっこ' })], { weather: ["rain"], times: ["day"], target: target({ platform: "novelai" }) }), plan = planCombinations(s, catalog);
  const rows = store.resultRows(plan, buildTitles(plan, {})), csv = store.toCsv(rows, s, catalog), lines = csv.trimEnd().split("\r\n");
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.equal(lines.length, 3);
  assert.ok(lines[1].startsWith('"\'=1+1（雨・昼）"'));
  assert.ok(lines[2].includes('"かぎ""かっこ"') && lines[2].includes('"反映なし","反映なし"'));
  assert.equal(store.toAllText(rows, s, catalog).split("■ ").length, 3);
});

/* 応答 */
test("30施設×6天気×7時間帯の計算が、入力の妨げにならない時間で終わる", () => {
  const s = make(dictionary.facilities.filter((f) => f.space === "outdoor").slice(0, 30).map((f) => item(f.id)), { weather: ALL_WEATHER, times: ALL_TIMES });
  const start = performance.now(), plan = planCombinations(s, catalog); buildTitles(plan, {});
  assert.equal(plan.total, 1260);
  assert.ok(performance.now() - start < 100, `${performance.now() - start}ms`);
});
