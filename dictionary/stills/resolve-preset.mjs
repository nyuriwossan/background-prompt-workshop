// 施設 × 世界観 → 配置物（基本・推奨・特殊）を決める参照実装。Phase 2 で TypeScript に移す。
export const TIERS = ["basic", "recommended", "special"];

export function createResolver({ worlds, objects, presets, rules }) {
  const W = new Map(worlds.map((w) => [w.id, w]));
  const O = new Map(objects.map((o) => [o.id, o]));
  const base = new Map(), variant = new Map();
  for (const p of presets) p.worldId ? variant.set(`${p.facilityId}|${p.worldId}`, p) : base.set(p.facilityId, p);
  const avoid = new Map(Object.entries(rules.avoid).map(([w, list]) => [w, new Set(list)]));

  /** この配置物は、この世界観に置けるか */
  function fits(objectId, worldId) {
    if (avoid.get(worldId)?.has(objectId)) return false;
    const w = W.get(worldId), ctx = O.get(objectId).ctx;
    if (w.allow.includes("ALL") || ctx.includes("*")) return true;
    // 和の怪異・仙侠では、西洋や近代の物を「魔法だから可」とは扱わない
    const strict = w.strictMagic && ctx.some((c) => "WIEM".includes(c));
    return ctx.some((c) => !(strict && c === "G") && (w.allow.includes(c) || c === w.short || rules.worldGroups[c]?.includes(worldId)));
  }

  /** 手作りの派生があればそれを、無ければ基本プリセットに置き換え規則を当てて返す */
  function resolve(facilityId, worldId = null) {
    const b = base.get(facilityId);
    const pickTiers = (p) => Object.fromEntries(TIERS.map((t) => [t, [...p[t]]]));
    if (!worldId) return { ...pickTiers(b), changes: [], curated: true };
    const v = variant.get(`${facilityId}|${worldId}`);
    if (v) return { ...pickTiers(v), changes: [], curated: true };
    const seen = new Set(TIERS.flatMap((t) => b[t]).filter((o) => fits(o, worldId)));
    const out = { basic: [], recommended: [], special: [] }, changes = [];
    for (const t of TIERS) for (const o of b[t]) {
      if (fits(o, worldId)) { out[t].push(o); continue; }
      let to = null;
      for (const key of W.get(worldId).subKeys) {
        const candidate = rules.substitutions[o]?.[key];
        if (candidate && candidate !== o && fits(candidate, worldId)) { to = seen.has(candidate) ? null : candidate; break; }
      }
      if (to) { seen.add(to); out[t].push(to); }
      changes.push({ from: o, to });
    }
    return { ...out, changes, curated: false };
  }
  return { fits, resolve };
}

/** 差分（diff）を基本プリセットに当てて、派生の完全形を作る */
export function applyDiff(basePreset, diff) {
  const tier = new Map(TIERS.flatMap((t) => basePreset[t].map((o) => [o, t])));
  for (const o of diff.remove) tier.delete(o);
  for (const [o, t] of diff.move) tier.set(o, t);
  for (const [o, t] of diff.add) tier.set(o, t);
  return Object.fromEntries(TIERS.map((t) => [t, [...tier].filter(([, x]) => x === t).map(([o]) => o)]));
}
