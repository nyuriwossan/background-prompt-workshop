import type { OutputStyle, TargetSettings } from "../background-data.ts";

export type Tier = "basic" | "recommended" | "special";
export const TIERS: Tier[] = ["basic", "recommended", "special"];
export type Tiers = Record<Tier, string[]>;

export type World = { id: string; short: string; ja: string; en: string; tag: string; parent: string; allow: string[]; subKeys?: string[]; strictMagic?: boolean };
export type Space = "indoor" | "outdoor" | "semi_outdoor" | "underground" | "underwater" | "aerial" | "space" | "otherworld";
export type Facility = {
  id: string; ja: string; short?: string; kw: string; en: string; category: string; space: Space;
  weather: "direct" | "window" | "none"; daylight: "sky" | "window" | "skylight" | "filtered" | "none"; opening: string;
  worlds: string[]; seasonLock?: string; timeHint?: string;
};
export type StillObject = { id: string; ja: string; en: string; tag: string; category: string; ctx: string[]; flags?: string[] };
export type Dictionary = {
  worlds: World[]; facilityCategories: { id: string; ja: string }[]; facilities: Facility[]; objectCategories: { id: string; ja: string }[]; objects: StillObject[];
  presets: ({ f: string; w: string | null } & Tiers)[];
  rules: { worldGroups: Record<string, string[]>; avoid: Record<string, string[]>; substitutions: Record<string, Record<string, string>> };
};

/** 窓・開口部。auto = 施設の既定と、選んだ配置物から決める */
export type OpeningSetting = "auto" | "none" | "window" | "skylight";

export type StillItem = {
  /** 複製しても重ならないID */
  uid: string;
  facilityId: string;
  /** 利用者が付けた名前。空なら辞書の名前 */
  name: string;
  /** false = 選択解除。設定は残す */
  active: boolean;
  /** null = 触っていない（世界観に合わせて基本の配置物が変わる） */
  objects: string[] | null;
  opening: OpeningSetting;
};

export type StillsState = {
  version: 1;
  worldId: string | null;
  items: StillItem[];
  /** "" = 指定なし。空の配列は「指定なし」1件として扱う */
  weather: string[];
  times: string[];
  /** 全施設共通の視点（既存の sceneData.perspectives のID。"" = 指定しない） */
  perspective: string;
  /** 外した組み合わせ。キーは「uid|効く天気|効く時間帯」 */
  excluded: string[];
  /** 手で直したタイトル。キーは excluded と同じ */
  titles: Record<string, string>;
  target: TargetSettings;
  outputStyle: OutputStyle;
};
