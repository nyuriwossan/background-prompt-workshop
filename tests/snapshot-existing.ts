// 既存2モードの出力を、全プリセット × 全生成先 × 短縮/詳細 × 人物の比重 で書き出す。
// 着手前（v2.5・main 1425766）の結果を fixtures/v2.5-output-hashes.json に固定し、1文字も変わっていないことを確かめる。
import { createHash } from "node:crypto";
import { createDefaultState, presets } from "../app/lib/background-data.ts";
import type { BackgroundState } from "../app/lib/background-data.ts";
import { getAdvice } from "../app/lib/advisor.ts";
import { generateOutput, japaneseSummary, labVariants } from "../app/lib/generator.ts";
import { exportDesign, migrateState } from "../app/lib/state-utils.ts";

const targets: [string, Partial<BackgroundState["target"]>][] = [
  ["generic", { platform: "generic" }],
  ["tsubaki", { platform: "pixai", pixaiModel: "tsubaki", tsubakiProMode: false }],
  ["tsubaki-pro", { platform: "pixai", pixaiModel: "tsubaki", tsubakiProMode: true }],
  ["pixai-tag", { platform: "pixai", pixaiModel: "tag" }],
  ["novelai", { platform: "novelai", novelaiEmphasis: true }],
];

export function snapshotExisting(): Record<string, string> {
  const out: Record<string, string> = {};
  const d = createDefaultState();
  const cases = [{ id: "default-scene", state: d }, { id: "default-simple", state: { ...d, backgroundMode: "simple" as const } },
    ...presets.map((p) => ({ id: p.id, state: migrateState({ ...structuredClone(d), ...structuredClone(p.patch), backgroundMode: p.mode, target: d.target }) }))];
  for (const { id, state } of cases) for (const [name, target] of targets) for (const relation of ["", "background_only"]) {
    const s: BackgroundState = structuredClone({ ...state, target: { ...state.target, ...target } });
    if (relation) { s.scene.subjectRelation = relation; s.simple.subjectRelation = relation; }
    const text = JSON.stringify([generateOutput(s, "short"), generateOutput(s, "detailed"), labVariants(s), japaneseSummary(s), getAdvice(s), exportDesign(s), migrateState(JSON.parse(JSON.stringify(s)))]);
    out[`${id}|${name}|${relation || "as-is"}`] = createHash("sha256").update(text).digest("hex").slice(0, 16);
  }
  return out;
}
if (process.argv[2] === "--write") {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(process.argv[3], `${JSON.stringify(snapshotExisting(), null, 0).replaceAll(",", ",\n")}\n`);
}
