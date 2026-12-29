import { TIERS } from "./types.ts";
import type { Dictionary, Facility, StillObject, Tiers, World } from "./types.ts";

export type Resolved = Tiers & { changes: { from: string; to: string | null }[]; curated: boolean };
export type Catalog = ReturnType<typeof createCatalog>;

/** カタカナをひらがなに寄せ、大文字小文字と空白を無視する */
export const normalize = (value: string) => value.toLowerCase().replace(/[ァ-ヶ]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0x60)).replace(/\s+/g, "");

/** 辞書を引くための入れ物。施設 × 世界観 → 配置物の決め方は dictionary/stills/resolve-preset.mjs と同じ（テストで照合する） */
export function createCatalog(d: Dictionary) {
  const worlds = new Map(d.worlds.map((x) => [x.id, x]));
  const facilities = new Map(d.facilities.map((x) => [x.id, x]));
  const objects = new Map(d.objects.map((x) => [x.id, x]));
  const base = new Map<string, Tiers>(), curated = new Map<string, Tiers>();
  for (const p of d.presets) if (p.w) curated.set(`${p.f}|${p.w}`, p); else base.set(p.f, p);
  const avoid = new Map(Object.entries(d.rules.avoid).map(([w, list]) => [w, new Set(list)]));
  const facilityKeys = d.facilities.map((x) => [normalize(`${x.ja} ${x.kw} ${x.en}`), x] as const);
  const objectKeys = d.objects.map((x) => [normalize(`${x.ja} ${x.en} ${x.tag}`), x] as const);

  /** この配置物は、この世界観に置けるか（世界観を選んでいなければ常に置ける） */
  function fits(objectId: string, worldId: string | null): boolean {
    if (!worldId) return true;
    const w = worlds.get(worldId), o = objects.get(objectId);
    if (!w || !o || avoid.get(worldId)?.has(objectId)) return false;
    if (w.allow.includes("ALL") || o.ctx.includes("*")) return true;
    // 和の怪異・仙侠では、西洋や近代の物を「魔法だから可」とは扱わない
    const strict = w.strictMagic && o.ctx.some((c) => "WIEM".includes(c));
    return o.ctx.some((c) => !(strict && c === "G") && (w.allow.includes(c) || c === w.short || d.rules.worldGroups[c]?.includes(worldId)));
  }

  function resolve(facilityId: string, worldId: string | null): Resolved {
    const b = base.get(facilityId);
    if (!b) return { basic: [], recommended: [], special: [], changes: [], curated: false };
    const copy = (p: Tiers) => ({ basic: [...p.basic], recommended: [...p.recommended], special: [...p.special] });
    if (!worldId || !worlds.has(worldId)) return { ...copy(b), changes: [], curated: true };
    const c = curated.get(`${facilityId}|${worldId}`);
    if (c) return { ...copy(c), changes: [], curated: true };
    const seen = new Set(TIERS.flatMap((t) => b[t]).filter((o) => fits(o, worldId)));
    const out: Resolved = { basic: [], recommended: [], special: [], changes: [], curated: false };
    for (const t of TIERS) for (const o of b[t]) {
      if (fits(o, worldId)) { out[t].push(o); continue; }
      let to: string | null = null;
      for (const key of worlds.get(worldId)!.subKeys || []) {
        const candidate = d.rules.substitutions[o]?.[key];
        if (candidate && candidate !== o && fits(candidate, worldId)) { to = seen.has(candidate) ? null : candidate; break; }
      }
      if (to) { seen.add(to); out[t].push(to); }
      out.changes.push({ from: o, to });
    }
    return out;
  }

  const find = <T,>(keys: (readonly [string, T])[], query: string) => { const q = normalize(query); return q ? keys.filter(([k]) => k.includes(q)).map(([, x]) => x) : []; };
  return {
    data: d, worlds, facilities, objects, fits, resolve,
    searchFacilities: (query: string): Facility[] => find<Facility>(facilityKeys, query),
    searchObjects: (query: string): StillObject[] => find<StillObject>(objectKeys, query),
    world: (id: string | null): World | null => (id ? worlds.get(id) || null : null),
  };
}
