// 代表12施設の試し描き用シート（Markdown）を作る。
// node --experimental-strip-types scripts/make-trial-sheet.ts > 出力先
import { readFileSync } from "node:fs";
import { createDefaultTarget } from "../app/lib/background-data.ts";
import { createCatalog } from "../app/lib/stills/catalog.ts";
import { planCombinations } from "../app/lib/stills/combine.ts";
import { composeStill } from "../app/lib/stills/compose.ts";
import { createDefaultStills, describeStill } from "../app/lib/stills/store.ts";
import { buildTitles } from "../app/lib/stills/title.ts";
import type { StillItem, StillsState } from "../app/lib/stills/types.ts";

const catalog = createCatalog(JSON.parse(readFileSync(new URL("../app/lib/stills/dictionary.json", import.meta.url), "utf8")));
const cases: [string, string | null, string, string, string, Partial<StillItem>?][] = [
  ["study_home_office", null, "rain", "night", "雨が窓の外だけに見えるか。部屋の中が濡れていないか"],
  ["classroom", "modern_japan", "clear", "sunset", "日本の教室に見えるか。夕方の光が窓から入るか"],
  ["kitchen", "edo_townspeople", "", "morning", "江戸の台所に見えるか。冷蔵庫など今の物が混ざらないか"],
  ["live_house", null, "", "", "窓のない屋内に見えるか。客や演者が描かれないか"],
  ["photography_studio", null, "rain", "morning", "もとは窓のない施設。設定で足した窓と、外の雨が描かれるか", { opening: "window" }],
  ["botanical_greenhouse", null, "cloudy", "day", "ガラス屋根の向こうに曇り空が見えるか"],
  ["station_platform", "postwar_showa", "rain", "sunset", "屋根の外だけに雨が降っているか。昭和に見えるか"],
  ["shinto_shrine", null, "snow", "dawn", "雪の早朝に見えるか。参拝客が描かれないか"],
  ["throne_room", "high_fantasy", "storm", "night", "窓の外の嵐と、広さが出るか。王が描かれないか"],
  ["coral_reef", null, "", "day", "水中の光に見えるか。ダイバーが描かれないか"],
  ["cloud_sea_terrace", "mythic_divine", "", "sunset", "雲海の上のテラスに見えるか"],
  ["spaceship_cabin", "space_opera", "", "", "宇宙船の船室に見えるか。地上の天気や青空が出ないか"],
];
const targets = [["PixAI Tsubaki系・詳細版", { platform: "pixai", pixaiModel: "tsubaki" }, "detailed"], ["PixAI Tsubaki系・短縮版", { platform: "pixai", pixaiModel: "tsubaki" }, "short"], ["NovelAI・詳細版", { platform: "novelai" }, "detailed"]] as const;
const out = ["# 代表12施設の試し描きシート", "", "背景スチル一括生成が実際に出す英文です（画像ではまだ1件も確かめていません）。縦横比とモデルをそろえ、1例につき2〜4枚で見ると、偶然の失敗と語句の問題を分けやすくなります。", "", "全例に共通して見る点：人物が描かれないか／施設に見えるか／配置物がどれだけ出たか。", ""];
cases.forEach(([facilityId, worldId, weather, time, check, extra], i) => {
  const item: StillItem = { uid: "i1", facilityId, name: "", active: true, objects: null, opening: "auto", ...extra };
  targets.forEach(([label, target, outputStyle], n) => {
    const state: StillsState = { ...createDefaultStills(), worldId, items: [item], weather: weather ? [weather] : [], times: time ? [time] : [], target: { ...createDefaultTarget(), ...target }, outputStyle };
    const plan = planCombinations(state, catalog), [group] = plan.groups, [c] = group.combinations, p = composeStill(c, group, state, catalog);
    if (!n) out.push(`## ${i + 1}. ${[...buildTitles(plan, {}).values()][0].text}`, "", `- 見る点：${check}`, `- ${describeStill(c, group, state, catalog).filter(([k]) => ["世界観", "配置物"].includes(k)).map(([k, v]) => `${k}：${v}`).join("\n- ")}`, "");
    out.push(`**${label}**`, "", "```text", p.positive, "```", "");
    if (p.negative) out.push("Undesired Content", "", "```text", p.negative, "```", "");
  });
});
console.log(out.join("\n"));
