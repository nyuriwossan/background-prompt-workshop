import type { OutputStyle, TargetSettings } from "../background-data.ts";
import { joinNatural, negativeOptions, negativeSupport, PERSPECTIVE_NATURAL, PERSPECTIVE_TAG, sentence, tagify, uniqueTags } from "../generator.ts";
import type { Catalog } from "./catalog.ts";
import type { Combination, CombinationGroup } from "./combine.ts";
import { SKYLIGHT_OBJECTS, WINDOW_OBJECTS } from "./opening.ts";
import type { Environment } from "./opening.ts";
import type { StillsState } from "./types.ts";

/**
 * 英文の組み立て。
 * 固定部分（施設 → 世界観 → 配置物 → 視点）は、同じ施設の全バリエーションで1文字も変えない。
 * 変化部分（天気・時間帯）は、opening.ts で「届く」と決まったものだけを書く。
 * 配置物は、短縮版・詳細版のどちらでも選んだ全部を書く。短縮版で短くするのは言い回しだけ。
 */
type Words = Record<string, string>;
const DIRECT_WEATHER: Words = { clear: "under clear skies", cloudy: "under an overcast sky", rain: "in steady rain", snow: "in falling snow", storm: "during a heavy storm" };
/** 屋根のある半屋外。中に雨が降り込まないよう「外で」と書く */
const COVERED_WEATHER: Words = { clear: "with clear skies outside", cloudy: "with an overcast sky outside", rain: "with steady rain falling outside", snow: "with snow falling outside", storm: "with a heavy storm outside" };
const SEEN_WEATHER: Words = { clear: "a clear sky", cloudy: "an overcast sky", rain: "rain", snow: "falling snow", storm: "a heavy storm" };
const TIME: Words = { dawn: "dawn", morning: "morning", day: "daytime", sunset: "sunset", dusk: "dusk", night: "night" };
const OUTDOOR_LIGHT: Words = { dawn: "pale early light", morning: "fresh morning light", day: "even daylight", sunset: "warm, low evening light", dusk: "fading blue light", night: "a dark sky" };
const GLASS_LIGHT: Words = { dawn: "pale early light", morning: "soft morning light", day: "natural daylight", sunset: "warm evening light", dusk: "fading blue light", night: "night darkness" };
/** 晴れていないときは、日差しを言い切らない */
const DULL_LIGHT: Words = { dawn: "dim early light", morning: "soft gray light", day: "soft gray light", sunset: "dim evening light", dusk: "fading gray light", night: "night darkness" };
const WATER_LIGHT: Words = { bright: "Bright, rippling light filters down through the water", dim: "Dim, warm-toned light filters down through the water", dark: "The water is dark, with only faint light" };
const WATER_SHORT: Words = { bright: "bright light filtering down through the water", dim: "dim warm light filtering down through the water", dark: "dark water with faint light" };
const WATER_TAG: Words = { bright: "light rays, caustics", dim: "dim lighting, orange theme", dark: "dark, dim lighting" };

const WEATHER_TAG: Words = { clear: "clear sky", cloudy: "overcast", rain: "rain", snow: "snowing", storm: "storm" };
const TIME_TAG: Words = { dawn: "dawn", morning: "morning", day: "day", sunset: "sunset", dusk: "dusk", night: "night" };
const LIGHT_TAG: Words = { dawn: "soft light", morning: "morning light", day: "daylight", sunset: "warm light", dusk: "dim light", night: "night sky" };
const GLASS_WEATHER_TAG: Words = { clear: "clear sky outside window", cloudy: "overcast sky outside window", rain: "rain outside window", snow: "snow outside window", storm: "storm outside window" };
/** 半屋外は屋内にも屋外にも寄せない */
const SPACE_TAG: Words = { indoor: "indoors", outdoor: "outdoors", semi_outdoor: "", underground: "underground", underwater: "underwater", aerial: "sky", space: "", otherworld: "" };

const dull = (weather: string) => Boolean(weather) && weather !== "clear";
const PLURAL_GLASS = new Set(["large_windows", "window_curtains", "sheer_curtain", "venetian_blinds", "wooden_shutters"]);

/** 窓の呼び方。選んだ窓の数・種類に合わせる */
function glassName(env: Environment, objects: string[], opening: string) {
  if (env.exposure === "skylight") return objects.includes("glass_dome") ? "the glass dome" : "the skylight";
  if (objects.includes("curved_glass_wall")) return "the glass wall";
  return opening === "large_window" || objects.some((id) => PLURAL_GLASS.has(id)) ? "the windows" : "the window";
}

const AT: Words = { dawn: "at dawn", morning: "in the morning", day: "in the daytime", sunset: "at sunset", dusk: "at dusk", night: "at night" };
const COVERED_ONLY: Words = { clear: "The skies outside are clear", cloudy: "The sky outside is overcast", rain: "Steady rain is falling outside", snow: "Snow is falling outside", storm: "A heavy storm is raging outside" };

/** 詳細版：天気・時間帯の文（"" = 書かない） */
function environmentSentence(c: Combination, objects: string[]): string {
  const { env, weather: w, time: t } = c;
  if (env.exposure === "none" || (!w && !t)) return "";
  if (env.exposure === "filtered") return WATER_LIGHT[t];
  if (env.exposure === "translucent") return t === "night" ? "It is night, and the stained glass is dark" : `It is ${TIME[t]}, with ${GLASS_LIGHT[t]} coming through the stained glass`;
  const light = dull(w) ? DULL_LIGHT[t] : null;
  if (env.exposure === "direct" || env.exposure === "sky_only") {
    const covered = c.facility.space === "semi_outdoor";
    if (!t) return covered ? COVERED_ONLY[w] : `The scene is set ${DIRECT_WEATHER[w]}`;
    if (!w) return `It is ${TIME[t]}, with ${OUTDOOR_LIGHT[t]}`;
    // 夜は、天気と「暗い空」を重ねて書かない
    if (covered) return `It is ${TIME[t]}, ${COVERED_WEATHER[w]}${t === "night" ? "" : ` and ${light || OUTDOOR_LIGHT[t]}`}`;
    return `It is ${TIME[t]} ${DIRECT_WEATHER[w]}${t === "night" ? "" : `, with ${light || OUTDOOR_LIGHT[t]}`}`;
  }
  const glass = glassName(env, objects, c.facility.opening), where = env.exposure === "skylight" ? `above ${glass}` : `outside ${glass}`;
  if (!t) return `${SEEN_WEATHER[w]} is visible ${where}`;
  if (t === "night") return `It is night, with ${w ? `${SEEN_WEATHER[w]} visible` : "darkness"} ${where}`;
  return `It is ${TIME[t]}, with ${w ? `${SEEN_WEATHER[w]} visible ${where} and ` : ""}${light || GLASS_LIGHT[t]} coming through ${w ? "the glass" : glass}`;
}

/** 短縮版：同じ内容を、文の最後に付ける句として書く */
function environmentPhrase(c: Combination, objects: string[]): string {
  const { env, weather: w, time: t } = c;
  if (env.exposure === "none" || (!w && !t)) return "";
  if (env.exposure === "filtered") return WATER_SHORT[t];
  if (env.exposure === "translucent") return t === "night" ? "at night, dark stained glass" : `${AT[t]}, light through the stained glass`;
  if (env.exposure === "direct" || env.exposure === "sky_only") return [AT[t], w && (c.facility.space === "semi_outdoor" ? COVERED_WEATHER : DIRECT_WEATHER)[w]].filter(Boolean).join(", ");
  const glass = glassName(env, objects, c.facility.opening), where = env.exposure === "skylight" ? `above ${glass}` : `outside ${glass}`;
  return [AT[t], w ? `${SEEN_WEATHER[w]} ${where}` : t === "night" ? `darkness ${where}` : `light through ${glass}`].filter(Boolean).join(", ");
}

function environmentTags(c: Combination, objects: string[], short: boolean): string[] {
  const { env, weather: w, time: t } = c;
  if (env.exposure === "none" || (!w && !t)) return [];
  if (env.exposure === "filtered") return [WATER_TAG[t] || ""];
  const light = t ? (dull(w) ? (t === "night" ? "" : "dim light") : LIGHT_TAG[t]) : "";
  if (env.exposure === "direct" || env.exposure === "sky_only") return [TIME_TAG[t], WEATHER_TAG[w], short ? "" : light];
  if (env.exposure === "translucent") return [TIME_TAG[t], short || t === "night" ? "" : "light through stained glass"];
  const pane = env.exposure === "skylight" ? (objects.includes("glass_dome") ? "glass dome" : "skylight") : "window";
  const seen = w ? (pane === "window" ? GLASS_WEATHER_TAG[w] : GLASS_WEATHER_TAG[w].replace("outside window", `above ${pane}`)) : "";
  return [TIME_TAG[t], pane, seen, short || !t || t === "night" ? "" : dull(w) ? "dim light" : `light through ${pane}`];
}

export type StillPrompt = { positive: string; negative: string | null };

const NEGATIVE_FOR_STILLS = { ...Object.fromEntries(negativeOptions.map((x) => [x.id, x])) } as Record<string, (typeof negativeOptions)[number]>;

export function stillsNegative(target: TargetSettings): { text: string | null; handlesPeople: boolean } {
  if (!negativeSupport({ target }).supported || !target.negativeEnabled) return { text: null, handlesPeople: false };
  const natural = target.platform === "pixai" && target.pixaiModel === "tsubaki";
  // 背景だけを作るモードなので、人物は項目の設定にかかわらず必ず入れる
  const ids = ["people", ...negativeOptions.map((x) => x.id).filter((id) => id !== "people" && target.negativeItems.includes(id))];
  return { text: uniqueTags(ids.map((id) => (natural ? NEGATIVE_FOR_STILLS[id].natural : NEGATIVE_FOR_STILLS[id].tag))).join(", "), handlesPeople: true };
}

/** 利用者が開口部を「あり」にしたのに、窓の配置物がないときだけ、窓そのものを書き足す */
function openingWords({ item, objects }: Pick<CombinationGroup, "item" | "objects">): { en: string; tag: string } | null {
  if (item.opening === "window" && !objects.some((id) => WINDOW_OBJECTS.includes(id))) return { en: "a window", tag: "window" };
  if (item.opening === "skylight" && !objects.some((id) => SKYLIGHT_OBJECTS.includes(id))) return { en: "a skylight", tag: "skylight" };
  return null;
}

/** 水の中にある建物・乗り物の「中」。underwater と書くと、部屋の中まで水で満たされやすい */
const DRY_UNDERSEA = new Set(["submarine_interior", "underwater_city_dome", "underwater_station_corridor"]);

/** 固定部分：同じ施設なら、天気・時間帯が変わっても同じ文字列になる */
export function fixedPart(group: Pick<CombinationGroup, "item" | "facility" | "objects">, state: StillsState, catalog: Catalog): { natural: string; tags: string[] } {
  const { facility, objects } = group, world = catalog.world(state.worldId), short = state.outputStyle === "short";
  const opening = openingWords(group), known = objects.map((id) => catalog.objects.get(id)).filter((x) => x !== undefined);
  const items: { en: string; tag: string }[] = opening ? [...known, opening] : known;
  const view = PERSPECTIVE_NATURAL[state.perspective] || "", list = joinNatural(items.map((x) => x.en));
  const place = [world ? `${facility.en} in ${world.en}` : facility.en, view].filter(Boolean).join(", ");
  const natural = short ? `${place}${list ? `, with ${list}` : ""}` : [sentence(`The background shows ${place}`), list && sentence(`The scene includes ${list}`)].filter(Boolean).join(" ");
  return { natural, tags: ["no humans", "scenery", DRY_UNDERSEA.has(facility.id) ? "indoors" : SPACE_TAG[facility.space], tagify(facility.en), PERSPECTIVE_TAG[state.perspective] || "", world?.tag || "", ...items.map((x) => x.tag)].filter(Boolean) };
}

export function composeStill(c: Combination, group: CombinationGroup, state: StillsState, catalog: Catalog): StillPrompt {
  const { target } = state, short = state.outputStyle === "short", fixed = fixedPart(group, state, catalog), negative = stillsNegative(target);
  if (target.platform === "novelai" || (target.platform === "pixai" && target.pixaiModel === "tag")) {
    return { positive: uniqueTags([...fixed.tags, ...environmentTags(c, group.objects, short)].filter(Boolean)).join(", "), negative: negative.text };
  }
  // ネガティブ欄に人物を書けないときだけ、本文にも「人物なし」を入れる
  const noPeople = !negative.handlesPeople;
  if (short) return { positive: [sentence([fixed.natural, environmentPhrase(c, group.objects)].filter(Boolean).join("; ")), noPeople ? "Background only, no people." : "Background only."].join(" "), negative: negative.text };
  return { positive: [fixed.natural, sentence(environmentSentence(c, group.objects)), `The background is the main visual focus${noPeople ? ", with no people in the scene" : ""}.`].filter(Boolean).join(" "), negative: negative.text };
}
