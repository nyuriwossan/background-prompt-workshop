import type { Catalog } from "./catalog.ts";
import type { Facility, OpeningSetting, StillItem } from "./types.ts";

/**
 * 窓・開口部と、天気・自然光の整合性。
 * 施設の既定だけでなく、選んだ配置物（大きな窓など）と、利用者が指定した開口部も合わせて決める。
 * ここで「届かない」と決まった天気・自然光は、英文・タイトル・組み合わせのどこにも出さない。
 */

/** 外が見える窓 */
export const WINDOW_OBJECTS = ["large_windows", "giant_window", "sliding_aluminum_window", "bay_window", "arched_window", "round_window", "window_frame", "window_curtains", "sheer_curtain", "venetian_blinds", "wooden_shutters", "curved_glass_wall"];
/** 上から光が入り、空が見える物 */
export const SKYLIGHT_OBJECTS = ["skylight", "glass_dome"];
/** 光は通すが、外の天気までは見えない物 */
export const TRANSLUCENT_OBJECTS = ["stained_glass_window", "rose_window"];

export type Exposure = "direct" | "window" | "skylight" | "translucent" | "filtered" | "sky_only" | "none";
export type Environment = {
  /** direct=屋外 / window・skylight=ガラス越し / translucent=光だけ / filtered=水面越しの光だけ / sky_only=空の明るさだけ / none=どちらも届かない */
  exposure: Exposure;
  weather: boolean;
  time: boolean;
  /** 天気・時間帯が届かない理由（統合の説明に使う） */
  reason: string;
  /** 利用者に知らせること */
  notices: string[];
  /** 「窓なし」の指定と食い違っている、窓の配置物 */
  conflicts: string[];
};

/** 開口部を変えられるのは、外に空がある屋内と地下だけ */
export const canSetOpening = (facility: Facility) => facility.space === "indoor" || facility.space === "underground";

export function defaultOpening(facility: Facility): Exclude<OpeningSetting, "auto"> {
  return facility.daylight === "skylight" ? "skylight" : facility.weather === "window" ? "window" : "none";
}

const env = (exposure: Exposure, reason = "", notices: string[] = [], conflicts: string[] = []): Environment => ({
  exposure, reason, notices, conflicts,
  weather: ["direct", "window", "skylight"].includes(exposure),
  time: exposure !== "none",
});

export function environmentOf(facility: Facility, item: Pick<StillItem, "opening">, objects: string[], catalog: Catalog): Environment {
  switch (facility.space) {
    case "outdoor": case "semi_outdoor": return env("direct");
    case "aerial": return facility.weather === "direct" ? env("direct") : env("sky_only", "雲の上なので、地上の天気は反映しません");
    case "underwater": return facility.daylight === "filtered" ? env("filtered", "水中なので天気は反映せず、時間帯は水面からの明るさとして3段階にまとめます") : env("none", "深い水中・海底施設なので、天気と時間帯は反映しません");
    case "space": return env("none", "宇宙・大気の外の環境なので、地上の天気と時間帯は反映しません");
    case "otherworld": return facility.daylight === "sky" ? env("sky_only", "現実の天気がない空間なので、天気は反映しません") : env("none", "現実の空がない空間なので、天気と時間帯は反映しません");
  }
  const pick = (list: string[]) => objects.filter((id) => list.includes(id));
  const windows = pick(WINDOW_OBJECTS), skylights = pick(SKYLIGHT_OBJECTS), glass = pick(TRANSLUCENT_OBJECTS);
  const names = (ids: string[]) => ids.map((id) => catalog.objects.get(id)?.ja || id).join("・");
  const fromObjects: Exposure | null = windows.length ? "window" : skylights.length ? "skylight" : glass.length ? "translucent" : null;
  const all = [...windows, ...skylights, ...glass];
  const noWindow = `${facility.space === "underground" ? "地下で、" : ""}窓がないため、天気と時間帯は反映しません`;
  const lightOnly = `光を通す${names(glass)}だけなので、外の天気は反映しません`;

  if (item.opening === "none") {
    if (!fromObjects) return env("none", noWindow);
    // 選んだ配置物は必ず英文に出るので、窓を描きながら「窓なし」にはできない。配置物を優先して知らせる
    return env(fromObjects, fromObjects === "translucent" ? lightOnly : "", [`「窓なし」にしていますが、${names(all)}を選んでいるため、窓があるものとして書きます。`], all);
  }
  if (item.opening === "window" || item.opening === "skylight") return env(item.opening);
  const base = defaultOpening(facility);
  if (base !== "none") return env(base);
  if (!fromObjects) return env("none", noWindow);
  return env(fromObjects, fromObjects === "translucent" ? lightOnly : "", [`もとは窓のない施設ですが、${names(all)}を選んだので、${fromObjects === "translucent" ? "外の光を書きます。" : "外の天気と光も書きます。"}`]);
}
