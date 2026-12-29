import { sceneData } from "../background-data.ts";
import type { Catalog } from "./catalog.ts";
import { environmentOf } from "./opening.ts";
import type { Environment } from "./opening.ts";
import type { Facility, StillItem, StillsState } from "./types.ts";

export const weatherOptions = sceneData.weather.filter((x) => x.id);
export const timeOptions = sceneData.times.filter((x) => x.id);
const labelOf = (list: { id: string; label: string }[], id: string) => list.find((x) => x.id === id)?.label || "";

/** 水面越しでは、細かい時間帯の差が見えないので3段階にまとめる */
export const FILTERED: Record<string, { id: string; label: string }> = {
  dawn: { id: "bright", label: "昼" }, morning: { id: "bright", label: "昼" }, day: { id: "bright", label: "昼" },
  sunset: { id: "dim", label: "夕方" }, dusk: { id: "dim", label: "夕方" }, night: { id: "dark", label: "夜" },
};

export type Combination = {
  /** 「uid|効く天気|効く時間帯」。除外とタイトルの保存に使う */
  key: string;
  item: StillItem;
  facility: Facility;
  env: Environment;
  /** 実際に効く天気・時間帯（"" = なし）。水中の時間帯は bright / dim / dark */
  weather: string;
  time: string;
  weatherLabel: string;
  timeLabel: string;
  /** この1件にまとめた、もとの組み合わせの数 */
  mergedFrom: number;
  excluded: boolean;
};
export type CombinationGroup = { item: StillItem; facility: Facility; env: Environment; objects: string[]; candidates: number; combinations: Combination[]; mergeNote: string; cautions: string[] };
export type CombinationPlan = { groups: CombinationGroup[]; candidates: number; merged: number; excluded: number; total: number };

/** 施設で実際に使う配置物。触っていなければ、世界観に合わせた「基本」 */
export const objectsOf = (item: StillItem, worldId: string | null, catalog: Catalog) => item.objects ?? catalog.resolve(item.facilityId, worldId).basic;

const conditions = (ids: string[], options: { id: string }[]) => {
  const list = ["", ...options.map((x) => x.id)].filter((id) => ids.includes(id));
  return list.length ? list : [""];
};

export function planCombinations(state: StillsState, catalog: Catalog): CombinationPlan {
  const weathers = conditions(state.weather, weatherOptions), times = conditions(state.times, timeOptions);
  const excludedKeys = new Set(state.excluded), world = catalog.world(state.worldId);
  const groups: CombinationGroup[] = [];
  for (const item of state.items) {
    const facility = catalog.facilities.get(item.facilityId);
    if (!item.active || !facility) continue;
    const objects = objectsOf(item, state.worldId, catalog), env = environmentOf(facility, item, objects, catalog);
    const byKey = new Map<string, Combination>();
    for (const w of weathers) for (const t of times) {
      const weather = env.weather ? w : "", filtered = env.exposure === "filtered" ? FILTERED[t] : null;
      const time = !env.time ? "" : filtered ? filtered.id : t;
      const key = `${item.uid}|${weather}|${time}`, found = byKey.get(key);
      if (found) { found.mergedFrom += 1; continue; }
      byKey.set(key, { key, item, facility, env, weather, time, weatherLabel: labelOf(weatherOptions, weather), timeLabel: filtered ? filtered.label : labelOf(timeOptions, time), mergedFrom: 1, excluded: excludedKeys.has(key) });
    }
    const combinations = [...byKey.values()], candidates = weathers.length * times.length, merged = candidates - combinations.length;
    const cautions = [...env.notices];
    if (facility.seasonLock === "winter" && env.weather && weathers.some((w) => w === "rain" || w === "storm")) cautions.push("雪や氷の景色に、雨・嵐を組み合わせています。雪が弱く描かれることがあります。");
    if (facility.timeHint === "night" && times.some((t) => t && t !== "night")) cautions.push("夜の場所ですが、夜以外の時間帯も選んでいます。");
    if (world && !facility.worlds.includes(world.id)) cautions.push(`「${world.ja}」には本来ない施設です。このまま作れますが、不自然になることがあります。`);
    groups.push({ item, facility, env, objects, candidates, combinations, cautions, mergeNote: merged ? `${env.reason || "同じ見た目になる条件があります"}。同じ内容になる${candidates}件を${combinations.length}件にまとめました。` : "" });
  }
  const sum = (f: (g: CombinationGroup) => number) => groups.reduce((n, g) => n + f(g), 0);
  const candidates = sum((g) => g.candidates), rows = sum((g) => g.combinations.length), excluded = sum((g) => g.combinations.filter((c) => c.excluded).length);
  return { groups, candidates, merged: candidates - rows, excluded, total: rows - excluded };
}
