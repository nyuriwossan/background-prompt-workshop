import type { ReactNode } from "react";

/** 3つのモードで共通に使う部品（v3.0で page.tsx から移した。中身は変えていない） */
export type ChoiceItem = { id: string; label: string };

export function Section({ title, summary, children, open = false, tone }: { title: string; summary?: string; children: ReactNode; open?: boolean; tone?: string }) {
  return <details className={`section-card ${tone || ""}`} open={open}>
    <summary><span className="section-heading"><strong>{title}</strong><small>{summary || "未設定（出力に入りません）"}</small></span><span className="chevron" aria-hidden>⌄</span></summary>
    <div className="section-body">{children}</div>
  </details>;
}

export function ChoiceGroup({ label, options, value, onChange, multi = false, max, optional = false, disabled = {}, note }: {
  label: string; options: ChoiceItem[]; value: string | string[]; onChange: (id: string) => void;
  multi?: boolean; max?: number; optional?: boolean; disabled?: Record<string, string>; note?: string;
}) {
  const selected = Array.isArray(value) ? value : [value];
  // 非活性の理由は、同じ理由ごとにまとめて下に出す（スマホでもホバーなしで読める）
  const reasons = new Map<string, string[]>();
  for (const item of options) if (disabled[item.id]) reasons.set(disabled[item.id], [...(reasons.get(disabled[item.id]) || []), item.label]);
  return <fieldset className="choice-group"><legend>{label}{multi && max ? <span>{max}つまで</span> : optional ? <span>任意</span> : null}</legend>
    {note && <p className="choice-note">{note}</p>}
    <div className="chips">
      {options.map((item) => {
        const isSelected = selected.includes(item.id);
        const isDisabled = Boolean(disabled[item.id]);
        return <button key={item.id || "unset"} type="button" className={`chip ${isSelected ? "is-selected" : ""} ${item.id === "" ? "is-unset" : ""} ${isDisabled && isSelected ? "is-stale" : ""}`} aria-pressed={isSelected} disabled={isDisabled && !isSelected} title={disabled[item.id] || undefined} onClick={() => onChange(item.id)}>{item.label}{isSelected && <span aria-hidden>✓</span>}</button>;
      })}
    </div>
    {[...reasons].map(([reason, names]) => <p key={reason} className="disabled-reason"><b>{names.join("・")}</b>：{reason}</p>)}
  </fieldset>;
}

export function Step({ index, title, summary, children, id }: { index: number; title: string; summary?: string; children: ReactNode; id?: string }) {
  return <section className="step" id={id} aria-labelledby={`step-${index}`}>
    <header className="step-head"><span className="step-index" aria-hidden>{index}</span><div><h2 id={`step-${index}`}>{title}</h2>{summary && <p>{summary}</p>}</div></header>
    {children}
  </section>;
}

export function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (value: boolean) => void; children: ReactNode }) {
  return <label className="toggle"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><span className="toggle-track" aria-hidden /><span>{children}</span></label>;
}
