import { useMemo, useState } from "react";
import type { Catalog } from "../../lib/stills/catalog.ts";
import { objectsOf } from "../../lib/stills/combine.ts";
import { canSetOpening, defaultOpening, environmentOf } from "../../lib/stills/opening.ts";
import type { OpeningSetting, StillItem, StillObject } from "../../lib/stills/types.ts";
import { ChoiceGroup } from "../controls.tsx";
import { CheckChip } from "./check-chip.tsx";

/** これを超えると、描き分けられない物が出やすいという目安（制限はしない） */
export const MANY_OBJECTS = 8;
const SEARCH_LIMIT = 40;
const TIER_LABEL = { basic: "基本", recommended: "おすすめ", special: "変化をつける物" } as const;
const DEFAULT_LABEL = { none: "窓なし", window: "窓あり", skylight: "天窓あり" };

export type SettingsActions = { rename: (name: string) => void; opening: (value: OpeningSetting) => void; object: (id: string, on: boolean) => void; objects: (ids: string[] | null, message: string) => void; duplicate: () => void; deactivate: () => void; remove: () => void };

export function FacilitySettings({ item, worldId, catalog, canRemove, actions }: { item: StillItem; worldId: string | null; catalog: Catalog; canRemove: boolean; actions: SettingsActions }) {
  const facility = catalog.facilities.get(item.facilityId)!, world = catalog.world(worldId);
  const objects = objectsOf(item, worldId, catalog), chosen = new Set(objects), env = environmentOf(facility, item, objects, catalog);
  const tiers = useMemo(() => catalog.resolve(item.facilityId, worldId), [catalog, item.facilityId, worldId]);
  const [query, setQuery] = useState("");
  // 一覧から足した物は、チェックを外してもこの画面にいる間は残す（押した物が消えて並びがずれないように）
  const known = new Set([...tiers.basic, ...tiers.recommended, ...tiers.special]);
  const [seen, setSeen] = useState<string[]>(() => objects);
  const extras = [...new Set([...seen, ...objects])].filter((id) => !known.has(id));
  const found = useMemo(() => (query.trim() ? catalog.searchObjects(query) : []), [catalog, query]);
  const misfits = objects.filter((id) => !catalog.fits(id, worldId));
  const chip = (o: StillObject | undefined) => o && <CheckChip key={o.id} checked={chosen.has(o.id)} onChange={(on) => { if (on) setSeen((list) => [...new Set([...list, o.id])]); actions.object(o.id, on); }}>{o.ja}{!catalog.fits(o.id, worldId) && <small className="warn">世界観に合わない</small>}{o.flags?.includes("person_like") && <small>人の形の物</small>}{o.flags?.includes("text_prone") && <small>文字が出やすい</small>}</CheckChip>;
  const basicOnly = objects.length === tiers.basic.length && tiers.basic.every((id) => chosen.has(id));

  return <div className="facility-settings">
    <label className="text-field"><span>タイトルに使う名前</span><input value={item.name} maxLength={40} onChange={(event) => actions.rename(event.target.value)} placeholder={facility.short || facility.ja} /><small>空なら「{facility.short || facility.ja}」。英文は変わりません。</small></label>

    {canSetOpening(facility) && <ChoiceGroup label="窓・開口部" options={[{ id: "auto", label: `おまかせ（もとは${DEFAULT_LABEL[defaultOpening(facility)]}）` }, { id: "none", label: "窓なし" }, { id: "window", label: "窓あり" }, { id: "skylight", label: "天窓あり" }]} value={item.opening} onChange={(id) => actions.opening(id as OpeningSetting)} />}
    <p className="env-line">{env.weather && env.time ? "天気と時間帯を反映します。" : `${env.reason}。`}</p>
    {env.notices.map((text) => <p key={text} className="caution">{text}{env.conflicts.length > 0 && <button type="button" className="text-button" onClick={() => actions.objects(objects.filter((id) => !env.conflicts.includes(id)), "窓の配置物を外しました")}>窓の配置物を外す</button>}</p>)}

    <div className="objects-head"><strong>配置物 <b>{objects.length}点</b></strong>{!basicOnly && <button type="button" className="text-button" onClick={() => actions.objects(null, "配置物を基本に戻しました")}>{world ? "この世界観の基本に戻す" : "基本に戻す"}</button>}</div>
    {objects.length > MANY_OBJECTS && <p className="caution">{objects.length}点を選んでいます。全部を英文に入れますが、多いほど描かれない物が出やすくなります（目安は{MANY_OBJECTS}点まで）。</p>}
    {!objects.length && <p className="choice-note">配置物なしで、施設の名前だけを書きます。</p>}
    {misfits.length > 0 && <p className="caution">「{world?.ja}」に合わない物が{misfits.length}点あります：{misfits.map((id) => catalog.objects.get(id)?.ja).join("・")}<button type="button" className="text-button" onClick={() => actions.objects(objects.filter((id) => !misfits.includes(id)), "合わない物を外しました")}>合わない物を外す</button></p>}
    {objects.some((id) => catalog.objects.get(id)?.flags?.includes("person_like")) && <p className="caution">人の形の物（{objects.filter((id) => catalog.objects.get(id)?.flags?.includes("person_like")).map((id) => catalog.objects.get(id)?.ja).join("・")}）は、「人物なし」の指定とぶつかって消えたり、本物の人物として描かれたりすることがあります。</p>}
    {(["basic", "recommended", "special"] as const).map((tier) => tiers[tier].length > 0 && <div key={tier} className="object-tier"><p className="list-heading">{TIER_LABEL[tier]}</p><div className="check-grid">{tiers[tier].map((id) => chip(catalog.objects.get(id)))}</div></div>)}
    {extras.length > 0 && <div className="object-tier"><p className="list-heading">追加した物</p><div className="check-grid">{extras.map((id) => chip(catalog.objects.get(id)))}</div></div>}
    <div className="object-tier"><label className="search-field"><span className="search-icon" aria-hidden>⌕</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ほかの配置物を探して足す（例：本棚、ランプ）" aria-label="配置物を検索" /></label>
      {query.trim() && (found.length ? <div className="check-grid">{found.slice(0, SEARCH_LIMIT).map(chip)}</div> : <p className="choice-note">見つかりませんでした。別の言い方でも探せます。</p>)}
      {found.length > SEARCH_LIMIT && <p className="choice-note">{found.length}件のうち{SEARCH_LIMIT}件を表示しています。言葉を足すと絞り込めます。</p>}
    </div>

    <div className="settings-actions"><button type="button" onClick={actions.duplicate}>複製する</button><button type="button" onClick={actions.deactivate}>選択を外す</button>{canRemove && <button type="button" className="danger" onClick={actions.remove}>設定ごと消す</button>}</div>
  </div>;
}
