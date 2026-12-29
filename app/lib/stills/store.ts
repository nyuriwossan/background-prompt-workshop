import { createDefaultTarget, sceneData } from "../background-data.ts";
import type { TargetSettings } from "../background-data.ts";
import { negativeOptions } from "../generator.ts";
import type { Catalog } from "./catalog.ts";
import { timeOptions, weatherOptions } from "./combine.ts";
import type { Combination, CombinationGroup, CombinationPlan } from "./combine.ts";
import { composeStill } from "./compose.ts";
import { canSetOpening } from "./opening.ts";
import type { StillTitle } from "./title.ts";
import type { OpeningSetting, StillItem, StillsState } from "./types.ts";

/** 既存2モードの保存（background_prompt_workshop_draft_v1 など）とは別のキー。互いに読み書きしない */
export const STILLS_KEY = "background_prompt_workshop_stills_v1";
export const APP_MODE_KEY = "background_prompt_workshop_app_mode_v1";
export const STILLS_JSON_TYPE = "background-workshop-stills";

export const createDefaultStills = (): StillsState => ({ version: 1, worldId: null, items: [], weather: [], times: [], perspective: "", excluded: [], titles: {}, target: createDefaultTarget(), outputStyle: "detailed" });

/* ---------- 読み込み（端末内の保存・JSON） ---------- */

const record = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const text = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : "");
const strings = (x: unknown): string[] => (Array.isArray(x) ? [...new Set(x.filter((v): v is string => typeof v === "string"))] : []);

function cleanTarget(x: unknown): TargetSettings {
  const r = record(x), base = createDefaultTarget();
  return {
    platform: r.platform === "pixai" || r.platform === "novelai" ? r.platform : "generic",
    pixaiModel: r.pixaiModel === "tag" ? "tag" : "tsubaki",
    negativeEnabled: typeof r.negativeEnabled === "boolean" ? r.negativeEnabled : base.negativeEnabled,
    tsubakiProMode: typeof r.tsubakiProMode === "boolean" ? r.tsubakiProMode : base.tsubakiProMode,
    negativeItems: Array.isArray(r.negativeItems) ? strings(r.negativeItems).filter((id) => negativeOptions.some((o) => o.id === id)) : base.negativeItems,
    novelaiEmphasis: false,
  };
}

/** 壊れた値・辞書にないIDは、その項目だけ外す。外したものは missing に入れて知らせる */
export function restoreStills(raw: unknown, catalog: Catalog): { state: StillsState; missing: string[] } {
  const r = record(raw), missing: string[] = [], base = createDefaultStills(), uids = new Set<string>();
  const items: StillItem[] = [];
  for (const entry of Array.isArray(r.items) ? r.items : []) {
    const x = record(entry), facilityId = text(x.facilityId, 80), facility = catalog.facilities.get(facilityId);
    if (!facility) { missing.push(facilityId || "（施設IDなし）"); continue; }
    let uid = text(x.uid, 40);
    if (!uid || uid.includes("|") || uids.has(uid)) uid = nextUid([...uids]);
    uids.add(uid);
    const objects = Array.isArray(x.objects) ? strings(x.objects).filter((id) => catalog.objects.has(id) || (missing.push(id), false)) : null;
    const opening = canSetOpening(facility) && ["none", "window", "skylight"].includes(x.opening as string) ? (x.opening as OpeningSetting) : "auto";
    items.push({ uid, facilityId, name: text(x.name, 60), active: x.active !== false, objects, opening });
  }
  const worldId = typeof r.worldId === "string" && r.worldId ? r.worldId : null;
  if (worldId && !catalog.worlds.has(worldId)) missing.push(worldId);
  const pick = (value: unknown, options: { id: string }[]) => strings(value).filter((id) => id === "" || options.some((o) => o.id === id));
  const ownKey = (key: string) => uids.has(key.split("|")[0]);
  const titles = Object.fromEntries(Object.entries(record(r.titles)).filter(([k, v]) => ownKey(k) && typeof v === "string" && v).map(([k, v]) => [k, text(v, 120)]));
  return {
    missing,
    state: {
      ...base, items, worldId: worldId && catalog.worlds.has(worldId) ? worldId : null,
      weather: pick(r.weather, weatherOptions), times: pick(r.times, timeOptions),
      perspective: sceneData.perspectives.some((x) => x.id === r.perspective) ? (r.perspective as string) : "",
      excluded: strings(r.excluded).filter(ownKey), titles, target: cleanTarget(r.target), outputStyle: r.outputStyle === "short" ? "short" : "detailed",
    },
  };
}

export const exportStills = (state: StillsState) => JSON.stringify({ version: 1, type: STILLS_JSON_TYPE, state }, null, 2);
export const isStillsJson = (raw: unknown) => record(raw).type === STILLS_JSON_TYPE;

export function importStills(raw: unknown, catalog: Catalog) {
  const r = record(raw);
  if (r.type !== STILLS_JSON_TYPE) throw new Error("other-type");
  if (r.version !== 1 || !r.state || typeof r.state !== "object") throw new Error("unsupported-version");
  return restoreStills(r.state, catalog);
}

/* ---------- 編集 ---------- */

function nextUid(used: string[]) { let n = 1; while (used.includes(`i${n}`)) n += 1; return `i${n}`; }
/** 消した施設の番号を使い回さない（除外・タイトルの記録が別の施設に付かないようにする） */
const freshUid = (s: StillsState) => `i${Math.max(0, ...s.items.map((x) => Number(/^i(\d+)$/.exec(x.uid)?.[1] || 0))) + 1}`;
const mapItem = (s: StillsState, uid: string, f: (x: StillItem) => StillItem): StillsState => ({ ...s, items: s.items.map((x) => (x.uid === uid ? f(x) : x)) });

/** 一覧のチェック。外しても設定は残り、もう一度選ぶと元に戻る。複製したものも一緒に切り替える */
export function toggleFacility(s: StillsState, facilityId: string, on: boolean): StillsState {
  if (s.items.some((x) => x.facilityId === facilityId)) return { ...s, items: s.items.map((x) => (x.facilityId === facilityId ? { ...x, active: on } : x)) };
  return on ? { ...s, items: [...s.items, { uid: freshUid(s), facilityId, name: "", active: true, objects: null, opening: "auto" }] } : s;
}
export const setActive = (s: StillsState, uid: string, active: boolean) => mapItem(s, uid, (x) => ({ ...x, active }));
export const renameItem = (s: StillsState, uid: string, name: string) => mapItem(s, uid, (x) => ({ ...x, name: name.slice(0, 60) }));
export const setOpening = (s: StillsState, uid: string, opening: OpeningSetting) => mapItem(s, uid, (x) => ({ ...x, opening }));
export const setObjects = (s: StillsState, uid: string, objects: string[] | null) => mapItem(s, uid, (x) => ({ ...x, objects }));
export function toggleObject(s: StillsState, uid: string, objectId: string, on: boolean, catalog: Catalog): StillsState {
  return mapItem(s, uid, (x) => {
    const now = x.objects ?? catalog.resolve(x.facilityId, s.worldId).basic;
    return { ...x, objects: on ? [...now.filter((id) => id !== objectId), objectId] : now.filter((id) => id !== objectId) };
  });
}
export function duplicateItem(s: StillsState, uid: string, catalog: Catalog): StillsState {
  const index = s.items.findIndex((x) => x.uid === uid);
  if (index < 0) return s;
  const source = s.items[index], nameOf = (x: StillItem) => x.name || catalog.facilities.get(x.facilityId)?.short || catalog.facilities.get(x.facilityId)?.ja || "";
  const names = new Set(s.items.map(nameOf)), base = nameOf(source).replace(/\d+$/, "");
  let n = 2;
  while (names.has(`${base}${n}`)) n += 1;
  const copy: StillItem = { ...source, uid: freshUid(s), name: `${base}${n}`, active: true, objects: source.objects && [...source.objects] };
  return { ...s, items: [...s.items.slice(0, index + 1), copy, ...s.items.slice(index + 1)] };
}
export function removeItem(s: StillsState, uid: string): StillsState {
  const own = (key: string) => key.startsWith(`${uid}|`);
  return { ...s, items: s.items.filter((x) => x.uid !== uid), excluded: s.excluded.filter((k) => !own(k)), titles: Object.fromEntries(Object.entries(s.titles).filter(([k]) => !own(k))) };
}
export const setExcluded = (s: StillsState, keys: string[], excluded: boolean): StillsState => ({ ...s, excluded: excluded ? [...new Set([...s.excluded, ...keys])] : s.excluded.filter((k) => !keys.includes(k)) });
export function setTitle(s: StillsState, key: string, title: string | null): StillsState {
  const titles = { ...s.titles };
  if (title === null || !title.trim()) delete titles[key]; else titles[key] = title.slice(0, 120);
  return { ...s, titles };
}

/* ---------- 書き出し ---------- */

export const objectNames = (ids: string[], catalog: Catalog) => ids.map((id) => catalog.objects.get(id)?.ja || id);
export const itemName = (item: StillItem, group: Pick<CombinationGroup, "facility">) => item.name.trim() || group.facility.ja;
const perspectiveLabel = (id: string) => (id ? sceneData.perspectives.find((x) => x.id === id)?.label || "" : "指定なし");

/** 日本語の組み合わせ情報 */
export function describeStill(c: Combination, group: CombinationGroup, state: StillsState, catalog: Catalog): [string, string][] {
  const skipped = (chosen: string[], reaches: boolean) => (!reaches && chosen.some(Boolean) ? "反映なし" : "指定なし");
  return [
    ["施設", itemName(c.item, group) === c.facility.ja ? c.facility.ja : `${itemName(c.item, group)}（${c.facility.ja}）`],
    ["世界観", catalog.world(state.worldId)?.ja || "指定なし"],
    ["天気", c.weatherLabel || skipped(state.weather, group.env.weather)],
    ["時間帯", c.timeLabel || skipped(state.times, group.env.time)],
    ["視点", perspectiveLabel(state.perspective)],
    ["配置物", objectNames(group.objects, catalog).join("、") || "なし"],
  ];
}

const statusText = (t: StillTitle) => (t.valid ? "有効" : [t.status.includes("too_long") && `20字超過（${t.length}字）`, t.status.includes("duplicate") && "重複"].filter(Boolean).join("・"));
type Row = { c: Combination; g: CombinationGroup; title: StillTitle };
export const resultRows = (plan: CombinationPlan, titles: Map<string, StillTitle>): Row[] => plan.groups.flatMap((g) => g.combinations.filter((c) => !c.excluded).map((c) => ({ c, g, title: titles.get(c.key)! })));

export function toText({ c, g, title }: Row, state: StillsState, catalog: Catalog): string {
  const p = composeStill(c, g, state, catalog);
  return [`■ ${title.text}${title.valid ? "" : `　※${statusText(title)}`}`, describeStill(c, g, state, catalog).map(([k, v]) => `${k}：${v}`).join("／"), "", "[Positive]", p.positive, ...(p.negative ? ["", "[Negative]", p.negative] : [])].join("\n");
}
export const toAllText = (rows: Row[], state: StillsState, catalog: Catalog) => rows.map((r) => toText(r, state, catalog)).join("\n\n");

/** 表計算ソフトで数式として動く文字（= + - @ など）で始まるセルは、先頭に ' を付けて文字として扱わせる */
const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
export function toCsv(rows: Row[], state: StillsState, catalog: Catalog): string {
  const target = state.target.platform === "novelai" ? "NovelAI" : state.target.platform === "generic" ? "汎用" : state.target.pixaiModel === "tag" ? "PixAI タグ系" : "PixAI Tsubaki系";
  const head = ["タイトル", "文字数", "タイトルの状態", "施設", "世界観", "天気", "時間帯", "視点", "配置物", "生成先", "出力", "Positive", "Negative"];
  const body = rows.map((r) => { const p = composeStill(r.c, r.g, state, catalog); return [r.title.text, String(r.title.length), statusText(r.title), ...describeStill(r.c, r.g, state, catalog).map(([, v]) => v), target, state.outputStyle === "short" ? "短縮版" : "詳細版", p.positive, p.negative || ""]; });
  return `\uFEFF${[head, ...body].map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
}

/** 件数の表示 */
export const countLabel = (plan: CombinationPlan) => {
  const parts = [plan.merged && `統合${plan.merged}`, plan.excluded && `除外${plan.excluded}`].filter(Boolean).join("・");
  return { total: plan.total, detail: plan.candidates ? `候補${plan.candidates}件${parts ? `（${parts}）` : ""}` : "" };
};
