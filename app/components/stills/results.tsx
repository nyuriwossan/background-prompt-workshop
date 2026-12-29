import { useState } from "react";
import type { Catalog } from "../../lib/stills/catalog.ts";
import type { Combination, CombinationGroup } from "../../lib/stills/combine.ts";
import { composeStill } from "../../lib/stills/compose.ts";
import { describeStill, itemName, toText } from "../../lib/stills/store.ts";
import { TITLE_LIMIT, titleLength } from "../../lib/stills/title.ts";
import type { StillTitle } from "../../lib/stills/title.ts";
import type { StillsState } from "../../lib/stills/types.ts";

export type ResultActions = { copy: (text: string, message: string) => void; exclude: (keys: string[], excluded: boolean) => void; title: (key: string, text: string | null) => void };
type Shared = { state: StillsState; catalog: Catalog; actions: ResultActions };

function TitleBadges({ title }: { title: StillTitle }) {
  if (title.valid) return <span className="badge ok">{title.length}字</span>;
  return <>{title.status.includes("too_long") && <span className="badge bad">{title.length}字・{TITLE_LIMIT}字超過</span>}{title.status.includes("duplicate") && <span className="badge bad">重複</span>}</>;
}

function ResultRow({ c, group, title, state, catalog, actions }: Shared & { c: Combination; group: CombinationGroup; title: StillTitle | undefined }) {
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const conditions = [c.weatherLabel, c.timeLabel].filter(Boolean).join("・") || "天気・時間帯の指定なし";
  if (c.excluded || !title) return <li className="result-row is-excluded"><label className="row-check"><input type="checkbox" checked={false} onChange={() => actions.exclude([c.key], false)} /><span>{conditions}</span></label><span className="badge">除外中</span></li>;
  const prompt = open ? composeStill(c, group, state, catalog) : null;
  return <li className={`result-row ${title.valid ? "" : "has-problem"}`}>
    <div className="row-head"><label className="row-check"><input type="checkbox" checked onChange={() => actions.exclude([c.key], true)} aria-label={`${title.text}を生成に含める`} /><span className="row-title">{title.text}</span></label><TitleBadges title={title} /></div>
    {editing && <div className="title-edit"><input value={state.titles[c.key] ?? title.text} onChange={(event) => actions.title(c.key, event.target.value)} aria-label="タイトルを編集" autoFocus /><small>{titleLength((state.titles[c.key] ?? title.text).trim())} / {TITLE_LIMIT}字</small></div>}
    {!title.valid && <p className="caution">{title.status.includes("too_long") && `ZETAの登録名（${TITLE_LIMIT}字以内）には使えない長さです。`}{title.status.includes("duplicate") && "ほかの件と同じタイトルです。"}</p>}
    <div className="row-actions">
      <button type="button" onClick={() => actions.copy(title.text, title.valid ? "タイトルをコピーしました" : "コピーしました（登録名には使えないタイトルです）")}>タイトルをコピー</button>
      <button type="button" className="main" onClick={() => actions.copy(composeStill(c, group, state, catalog).positive, "英文をコピーしました")}>英文をコピー</button>
      <button type="button" onClick={() => setEditing((v) => !v)}>{editing ? "編集を閉じる" : "タイトルを直す"}</button>
      {title.manual && <button type="button" onClick={() => { actions.title(c.key, null); setEditing(false); }}>自動に戻す</button>}
    </div>
    <details className="inline-more" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}><summary>英文と内容を見る</summary>{prompt && <>
      <div className="prompt-box"><p>{prompt.positive}</p><button type="button" aria-label="英文をコピー" onClick={() => actions.copy(prompt.positive, "英文をコピーしました")}>⧉</button></div>
      {prompt.negative && <div className="prompt-box negative"><p>{prompt.negative}</p><button type="button" aria-label="ネガティブをコピー" onClick={() => actions.copy(prompt.negative!, "ネガティブをコピーしました")}>⧉</button></div>}
      <dl className="still-info">{describeStill(c, group, state, catalog).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <button type="button" className="text-button" onClick={() => actions.copy(toText({ c, g: group, title }, state, catalog), "この1件をまとめてコピーしました")}>この1件をまとめてコピー（タイトル・英文・内容）</button>
    </>}</details>
  </li>;
}

export function ResultGroup({ group, titles, initiallyOpen, ...shared }: Shared & { group: CombinationGroup; titles: Map<string, StillTitle>; initiallyOpen: boolean }) {
  // 閉じている施設の中身は作らない（件数が多くても重くならないように）
  const [open, setOpen] = useState(initiallyOpen);
  const keys = group.combinations.map((c) => c.key), kept = group.combinations.filter((c) => !c.excluded);
  const problems = kept.filter((c) => titles.get(c.key)?.valid === false).length;
  return <details className="section-card result-group" open={open} onToggle={(event) => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}>
    <summary><span className="section-heading"><strong>{itemName(group.item, group)}</strong><small>{kept.length}件{group.combinations.length > kept.length ? `（除外${group.combinations.length - kept.length}）` : ""}{group.mergeNote ? "・まとめた件あり" : ""}{problems ? `・タイトル要確認${problems}` : ""}</small></span><span className="chevron" aria-hidden>⌄</span></summary>
    {open && <div className="section-body">
      {group.mergeNote && <p className="merge-note">{group.mergeNote}</p>}
      {group.cautions.map((text) => <p key={text} className="caution">{text}</p>)}
      {group.combinations.length > 1 && <div className="group-actions"><button type="button" className="text-button" disabled={kept.length === keys.length} onClick={() => shared.actions.exclude(keys, false)}>全部入れる</button><button type="button" className="text-button" disabled={!kept.length} onClick={() => shared.actions.exclude(keys, true)}>全部外す</button></div>}
      <ul className="result-list">{group.combinations.map((c) => <ResultRow key={c.key} c={c} group={group} title={titles.get(c.key)} {...shared} />)}</ul>
    </div>}
  </details>;
}
