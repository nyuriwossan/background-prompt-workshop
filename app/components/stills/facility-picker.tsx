import { useMemo, useState } from "react";
import type { Catalog } from "../../lib/stills/catalog.ts";
import type { Facility } from "../../lib/stills/types.ts";
import { CheckChip } from "./check-chip.tsx";

/** 最初に並べる数。天気・時間帯まで遠くならないように絞る */
const FIRST = 14;
const SPACE_LABEL: Record<Facility["space"], string> = { indoor: "屋内", outdoor: "屋外", semi_outdoor: "半屋外", underground: "地下", underwater: "水中", aerial: "空中", space: "宇宙", otherworld: "異次元" };
export const spaceLabel = (f: Facility) => `${SPACE_LABEL[f.space]}${(f.space === "indoor" || f.space === "underground") && f.weather === "none" && f.daylight === "none" ? "・窓なし" : ""}`;

export function FacilityPicker({ catalog, worldId, selected, onToggle }: { catalog: Catalog; worldId: string | null; selected: Set<string>; onToggle: (id: string, on: boolean) => void }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(catalog.data.facilityCategories[0].id);
  const [limit, setLimit] = useState(FIRST);
  const list = useMemo(() => (query.trim() ? catalog.searchFacilities(query) : catalog.data.facilities.filter((f) => f.category === category)), [catalog, query, category]);
  const fits = worldId ? list.filter((f) => f.worlds.includes(worldId)) : list, others = worldId ? list.filter((f) => !f.worlds.includes(worldId)) : [];
  const row = (f: Facility) => <CheckChip key={f.id} checked={selected.has(f.id)} onChange={(on) => onToggle(f.id, on)}>{f.ja}<small>{spaceLabel(f)}</small></CheckChip>;
  return <div className="facility-picker">
    <label className="search-field"><span className="search-icon" aria-hidden>⌕</span><input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(FIRST); }} placeholder="施設を探す（例：しょさい、喫茶店、神社）" aria-label="施設を検索" /></label>
    {!query.trim() && <label className="select-field"><span>カテゴリ</span><select value={category} onChange={(event) => { setCategory(event.target.value); setLimit(FIRST); }}>{catalog.data.facilityCategories.map((c) => {
      const all = catalog.data.facilities.filter((f) => f.category === c.id), n = worldId ? all.filter((f) => f.worlds.includes(worldId)).length : all.length;
      return <option key={c.id} value={c.id}>{c.ja}（{worldId ? `合う${n} / 全${all.length}` : all.length}）</option>;
    })}</select></label>}
    {worldId && list.length > 0 && <p className="list-heading">この世界観に合う施設（{fits.length}件）</p>}
    {fits.length > 0 && <div className="check-grid">{fits.slice(0, limit).map(row)}</div>}
    {worldId && list.length > 0 && !fits.length && <p className="choice-note">{query.trim() ? "見つかった施設は、どれもこの世界観には本来ないものです。" : "このカテゴリには、この世界観に合う施設がありません。"}下の「ほかの施設」からも選べます。</p>}
    {fits.length > limit && <button type="button" className="text-button" onClick={() => setLimit((n) => n + 100)}>残り{fits.length - limit}件も表示</button>}
    {others.length > 0 && <details className="inline-more" key={`${worldId}|${category}`}><summary>ほかの施設（{others.length}件・この世界観には本来ないもの）</summary><div className="check-grid">{others.slice(0, 120).map(row)}</div>{others.length > 120 && <p className="choice-note">多いため120件まで表示しています。名前で検索すると絞り込めます。</p>}</details>}
    {!list.length && <p className="choice-note">見つかりませんでした。ひらがなや別の言い方でも探せます。</p>}
  </div>;
}
