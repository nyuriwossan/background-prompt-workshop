"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { sceneData } from "../../lib/background-data.ts";
import type { TargetSettings } from "../../lib/background-data.ts";
import { negativeOptions, negativeSupport } from "../../lib/generator.ts";
import type { Catalog } from "../../lib/stills/catalog.ts";
import { objectsOf, planCombinations, timeOptions, weatherOptions } from "../../lib/stills/combine.ts";
import * as store from "../../lib/stills/store.ts";
import { buildTitles, TITLE_LIMIT } from "../../lib/stills/title.ts";
import type { StillsState } from "../../lib/stills/types.ts";
import { ChoiceGroup, Section, Step, Toggle } from "../controls.tsx";
import { CheckChip } from "./check-chip.tsx";
import { FacilityPicker } from "./facility-picker.tsx";
import { FacilitySettings } from "./facility-settings.tsx";
import { ResultGroup } from "./results.tsx";

const WORLD_GROUPS: [string, string][] = [["realistic", "現代"], ["historical", "歴史・時代"], ["fantasy", "ファンタジー"], ["scifi", "SF・パンク"], ["horror", "ホラー・怪異"], ["post_apocalyptic", "終末"], ["otherworld", "異世界・海底"]];
/** 読み込んだ直後の知らせ */
type Notice = { text: string; undo?: StillsState };

function readDraft(catalog: Catalog): { state: StillsState; notice: Notice | null } {
  try {
    const raw = localStorage.getItem(store.STILLS_KEY);
    if (!raw) return { state: store.createDefaultStills(), notice: null };
    try {
      const { state, missing } = store.restoreStills(JSON.parse(raw), catalog);
      return { state, notice: missing.length ? { text: `今の辞書にない項目が${missing.length}件あったため、その部分だけ外して開きました` } : null };
    } catch {
      localStorage.setItem(`${store.STILLS_KEY}_broken`, raw);
      return { state: store.createDefaultStills(), notice: { text: "前回の内容を読み取れなかったため、新しく始めます" } };
    }
  } catch { return { state: store.createDefaultStills(), notice: { text: "この画面では端末への保存が使えません。残したいときはJSONで書き出してください" } }; }
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type })), link = document.createElement("a");
  link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** 天気・時間帯の複数選択。何も選んでいなければ「指定なし」1件として扱う */
function ConditionPicker({ options, value, onChange }: { options: { id: string; label: string }[]; value: string[]; onChange: (value: string[]) => void }) {
  const selected = value.length ? value : [""], ids = ["", ...options.map((o) => o.id)];
  const set = (id: string, on: boolean) => {
    // 「指定なし」だけの状態で何かを選んだら、それに置き換える（指定なしも作りたいときは、あとから足せる）
    const next = on ? (value.length ? [...value, id] : [id]) : selected.filter((x) => x !== id);
    onChange(ids.filter((x) => next.includes(x)));
  };
  return <>
    <div className="check-grid compact">{ids.map((id) => <CheckChip key={id || "unset"} checked={selected.includes(id)} onChange={(on) => set(id, on)}>{options.find((o) => o.id === id)?.label || "指定なし"}</CheckChip>)}</div>
    <div className="group-actions"><button type="button" className="text-button" onClick={() => onChange(options.map((o) => o.id))}>{options.length}種類すべて選ぶ</button><button type="button" className="text-button" disabled={!value.length} onClick={() => onChange([])}>指定なしに戻す</button></div>
  </>;
}

export function StillsMode({ catalog }: { catalog: Catalog }) {
  const [initial] = useState(() => readDraft(catalog));
  const [state, setState] = useState<StillsState>(initial.state);
  const [notice, setNotice] = useState<Notice | null>(initial.notice);
  const [tab, setTab] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const importRef = useRef<HTMLInputElement>(null), resultRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let failed = false;
    try { localStorage.setItem(store.STILLS_KEY, JSON.stringify(state)); } catch { failed = true; }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaveFailed(failed);
  }, [state]);
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(null), notice.undo ? 9000 : 3200); return () => window.clearTimeout(timer); }, [notice]);

  const plan = useMemo(() => planCombinations(state, catalog), [state, catalog]);
  const titles = useMemo(() => buildTitles(plan, state.titles), [plan, state.titles]);
  const counts = store.countLabel(plan), rows = () => store.resultRows(plan, titles);
  const invalid = [...titles.values()].filter((t) => !t.valid).length;
  const world = catalog.world(state.worldId), active = state.items.filter((x) => x.active), resting = state.items.filter((x) => !x.active);
  const selectedFacilities = useMemo(() => new Set(state.items.filter((x) => x.active).map((x) => x.facilityId)), [state.items]);
  const nameOf = (x: StillsState["items"][number]) => x.name.trim() || catalog.facilities.get(x.facilityId)!.ja;
  const current = active.find((x) => x.uid === tab) || null;
  const editedMisfits = state.worldId ? active.filter((x) => x.objects?.some((id) => !catalog.fits(id, state.worldId))) : [];

  const change = (next: (s: StillsState) => StillsState) => setState(next);
  /** 取り消せる操作。確認の窓は出さず、あとから戻せるようにする */
  const changeWithUndo = (next: StillsState, text: string) => { setNotice({ text, undo: state }); setState(next); };
  const patch = (value: Partial<StillsState>) => change((s) => ({ ...s, ...value }));
  const setTarget = (value: Partial<TargetSettings>) => change((s) => ({ ...s, target: { ...s.target, ...value } }));

  const copy = async (text: string, message: string) => {
    let ok = true;
    try { await navigator.clipboard.writeText(text); }
    catch { const area = document.createElement("textarea"); area.value = text; area.style.position = "fixed"; area.style.top = "0"; document.body.appendChild(area); area.select(); ok = document.execCommand("copy"); area.remove(); }
    setNotice({ text: ok ? message : "コピーできませんでした。英文を長押しして選んでください" });
  };
  const copyAll = () => (plan.total ? copy(store.toAllText(rows(), state, catalog), `${plan.total}件をまとめてコピーしました${invalid ? `（タイトル要確認${invalid}件を含む）` : ""}`) : setNotice({ text: "先に施設を選んでください" }));
  const importJson = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; if (!file) return;
    try {
      const { state: next, missing } = store.importStills(JSON.parse(await file.text()), catalog);
      setTab(null); changeWithUndo(next, `JSONを読み込みました${missing.length ? `（今の辞書にない${missing.length}件は外しました）` : ""}`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "";
      setNotice({ text: reason === "other-type" ? "このモードのJSONではありません。空間背景・シンプル背景のものは、モードを切り替えて「保存一覧」から読み込めます" : reason === "unsupported-version" ? "対応していない版のJSONです" : "読み込めないJSONです。書き出したファイルか確認してください" });
    }
    event.target.value = "";
  };

  const { target } = state, support = negativeSupport({ target });
  return <div className="stills-mode">
    <div className="workspace-grid"><div className="builder-column">
      <Step index={1} title="世界観" summary={world ? world.ja : "指定なし（どの施設もそのままの姿で作ります）"}>
        <label className="select-field"><span>世界観</span><select value={state.worldId || ""} onChange={(event) => patch({ worldId: event.target.value || null })}><option value="">指定なし</option>{WORLD_GROUPS.map(([id, label]) => <optgroup key={id} label={label}>{catalog.data.worlds.filter((w) => w.parent === id).map((w) => <option key={w.id} value={w.id}>{w.ja}</option>)}</optgroup>)}</select></label>
        <p className="choice-note">選ぶと、合う施設が先に並び、配置物もその世界観の物に変わります。手で変えた配置物はそのまま残ります。</p>
        {editedMisfits.length > 0 && <p className="caution">手で変えた{editedMisfits.map(nameOf).join("・")}に、この世界観に合わない物があります。<button type="button" className="text-button" onClick={() => changeWithUndo({ ...state, items: state.items.map((x) => (editedMisfits.includes(x) ? { ...x, objects: null } : x)) }, "この世界観の基本の配置物に戻しました")}>この世界観の基本に戻す</button></p>}
      </Step>

      <Step index={2} title="施設" summary={active.length ? `${active.length}か所を選択中` : "いくつでも選べます"}>
        {active.length > 0 && <div className="selected-facilities">
          <p className="list-heading">選んだ施設（押すと配置物や名前を変えられます。変えなくても作れます）</p>
          <div className="facility-tabs" role="tablist" aria-label="施設ごとの設定">{active.map((x) => <button key={x.uid} type="button" role="tab" id={`tab-${x.uid}`} aria-selected={tab === x.uid} aria-controls="facility-panel" className={tab === x.uid ? "is-selected" : ""} onClick={() => setTab((now) => (now === x.uid ? null : x.uid))}>{nameOf(x)}<small>配置物{objectsOf(x, state.worldId, catalog).length}</small></button>)}</div>
          {current && <div role="tabpanel" id="facility-panel" aria-labelledby={`tab-${current.uid}`}><div className="panel-head"><strong>{nameOf(current)}</strong><button type="button" className="text-button" onClick={() => setTab(null)}>閉じる</button></div>
            <FacilitySettings key={`${current.uid}|${state.worldId}`} item={current} worldId={state.worldId} catalog={catalog} canRemove={state.items.filter((x) => x.facilityId === current.facilityId).length > 1} actions={{
              rename: (name) => change((s) => store.renameItem(s, current.uid, name)),
              opening: (value) => change((s) => store.setOpening(s, current.uid, value)),
              object: (id, on) => change((s) => store.toggleObject(s, current.uid, id, on, catalog)),
              objects: (ids, message) => changeWithUndo(store.setObjects(state, current.uid, ids), message),
              duplicate: () => { const next = store.duplicateItem(state, current.uid, catalog); changeWithUndo(next, `「${nameOf(current)}」を複製しました`); setTab(next.items[next.items.findIndex((x) => x.uid === current.uid) + 1].uid); },
              deactivate: () => { change((s) => store.setActive(s, current.uid, false)); setTab(null); setNotice({ text: "選択を外しました。設定は残っています" }); },
              remove: () => { changeWithUndo(store.removeItem(state, current.uid), `「${nameOf(current)}」を消しました`); setTab(null); },
            }} /></div>}
        </div>}
        {resting.length > 0 && <details className="inline-more"><summary>外した施設（{resting.length}か所・設定は残っています）</summary><div className="resting-list">{resting.map((x) => <div key={x.uid}><span>{nameOf(x)}</span><button type="button" className="text-button" onClick={() => change((s) => store.setActive(s, x.uid, true))}>戻す</button><button type="button" className="text-button danger" onClick={() => changeWithUndo(store.removeItem(state, x.uid), `「${nameOf(x)}」の設定を消しました`)}>消す</button></div>)}</div></details>}
        <FacilityPicker catalog={catalog} worldId={state.worldId} selected={selectedFacilities} onToggle={(id, on) => change((s) => store.toggleFacility(s, id, on))} />
      </Step>

      <Step index={3} title="天気" summary={state.weather.length ? `${state.weather.length}種類` : "指定なし"}><ConditionPicker options={weatherOptions} value={state.weather} onChange={(weather) => patch({ weather })} /></Step>
      <Step index={4} title="時間帯" summary={state.times.length ? `${state.times.length}種類` : "指定なし"}><ConditionPicker options={timeOptions} value={state.times} onChange={(times) => patch({ times })} /></Step>

      <Section title="全施設に共通の設定" summary={`視点：${sceneData.perspectives.find((x) => x.id === state.perspective)?.label || "指定なし"}`}>
        <ChoiceGroup label="視点" options={[{ id: "", label: "指定なし" }, ...sceneData.perspectives.filter((x) => x.id)]} value={state.perspective} onChange={(perspective) => patch({ perspective })} />
        <div className="settings-actions"><button type="button" onClick={() => importRef.current?.click()}>JSONを読み込む</button><button type="button" className="danger" onClick={() => { setTab(null); changeWithUndo({ ...store.createDefaultStills(), target: state.target, outputStyle: state.outputStyle }, "すべての選択を消しました"); }}>最初からやり直す</button></div>
      </Section>
    </div>

    <aside className="output-column" aria-label="一括生成の結果" ref={resultRef} id="stills-results">
      <div className="step-head output-step"><span className="step-index" aria-hidden>5</span><div><h2>結果をコピー</h2><p>{plan.candidates ? <>{counts.detail} → 生成<b>{counts.total}件</b></> : "施設を選ぶと、ここに並びます"}</p></div></div>
      <div className="output-card">
        <div className="output-settings first">
          <ChoiceGroup label="生成先" options={[{ id: "generic", label: "汎用" }, { id: "pixai", label: "PIXAI" }, { id: "novelai", label: "NovelAI" }]} value={target.platform} onChange={(id) => setTarget({ platform: id as TargetSettings["platform"] })} />
          {target.platform === "pixai" && <ChoiceGroup label="PIXAIのモデル" options={[{ id: "tsubaki", label: "Tsubaki系（文章）" }, { id: "tag", label: "タグ系モデル" }]} value={target.pixaiModel} onChange={(id) => setTarget({ pixaiModel: id as TargetSettings["pixaiModel"] })} />}
          {target.platform === "pixai" && target.pixaiModel === "tsubaki" && <Toggle checked={target.tsubakiProMode} onChange={(tsubakiProMode) => setTarget({ tsubakiProMode })}>Pro / Ultraモードを使う（ネガティブ欄あり）</Toggle>}
          {support.supported && <Toggle checked={target.negativeEnabled} onChange={(negativeEnabled) => setTarget({ negativeEnabled })}>ネガティブも出力する</Toggle>}
          {support.supported && target.negativeEnabled && <details className="inline-more"><summary>ネガティブに入れるもの（人物は必ず入ります）</summary><div className="check-grid compact">{negativeOptions.filter((x) => x.id !== "people").map((x) => <CheckChip key={x.id} checked={target.negativeItems.includes(x.id)} onChange={(on) => setTarget({ negativeItems: on ? [...target.negativeItems, x.id] : target.negativeItems.filter((id) => id !== x.id) })}>{x.label}</CheckChip>)}</div></details>}
        </div>
        <div className="output-tabs" role="group" aria-label="出力の詳しさ">
          <button type="button" aria-pressed={state.outputStyle === "short"} className={state.outputStyle === "short" ? "active" : ""} onClick={() => patch({ outputStyle: "short" })}>短縮版<small>言い回しを短く</small></button>
          <button type="button" aria-pressed={state.outputStyle === "detailed"} className={state.outputStyle === "detailed" ? "active" : ""} onClick={() => patch({ outputStyle: "detailed" })}>詳細版<small>光の様子まで</small></button>
        </div>
        <p className="target-note">選んだ配置物は、どちらにも全部入ります。どの件も人物なしの背景として書きます。{!support.supported && "この生成先ではネガティブ欄を使わないため、「人物なし」を本文に入れています。"}</p>
        {saveFailed && <p className="caution">端末への自動保存ができませんでした。残したいときはJSONで書き出してください。</p>}
      </div>
      <Section title="まとめて使う" summary="全文コピー・CSV・JSON">
        <p className="choice-note">全文コピーは、タイトル・英文・内容を全件つなげた文章です。ほかの生成AIへまとめて頼むときに使えます。</p>
        <div className="output-secondary bulk"><button type="button" disabled={!plan.total} onClick={copyAll}>{plan.total ? `全文コピー（${plan.total}件）` : "全文コピー"}</button><button type="button" disabled={!plan.total} onClick={() => { download("background-stills.csv", store.toCsv(rows(), state, catalog), "text/csv;charset=utf-8"); setNotice({ text: `${plan.total}件をCSVに書き出しました` }); }}>CSVで書き出す</button><button type="button" onClick={() => { download("background-stills.json", store.exportStills(state), "application/json"); setNotice({ text: "設定をJSONに書き出しました" }); }}>JSONで書き出す</button><button type="button" onClick={() => importRef.current?.click()}>JSONを読み込む</button></div>
      </Section>
      {invalid > 0 && <p className="caution title-summary">そのままZETAの登録名に使えるタイトルは{titles.size - invalid}件、直しが必要なものは{invalid}件です（{TITLE_LIMIT}字超過か重複）。</p>}
      {plan.groups.map((group, index) => <ResultGroup key={group.item.uid} group={group} titles={titles} initiallyOpen={index === 0} state={state} catalog={catalog} actions={{ copy, exclude: (keys, excluded) => change((s) => store.setExcluded(s, keys, excluded)), title: (key, text) => change((s) => store.setTitle(s, key, text)) }} />)}
    </aside></div>

    <nav className="mobile-dock stills-dock" aria-label="操作"><div className="dock-count" role="status"><strong>{plan.total}件</strong><small>{plan.merged || plan.excluded ? counts.detail : `${active.length}施設`}</small></div><button type="button" className="dock-primary" disabled={!plan.total} onClick={() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>結果を見る</button></nav>
    <input ref={importRef} type="file" accept="application/json,.json" hidden onChange={importJson} />
    {notice && <div className="toast" role="status">{notice.text}{notice.undo && <button type="button" onClick={() => { setState(notice.undo!); setNotice(null); }}>元に戻す</button>}</div>}
  </div>;
}
