import type { ReactNode } from "react";

/** 選択の部品。iPhoneで「2回押さないと決まらない」ことがないよう、標準のチェックボックスを label で包む */
export function CheckChip({ checked, onChange, children, className = "" }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode; className?: string }) {
  return <label className={`check-chip ${checked ? "is-selected" : ""} ${className}`}><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><span className="check-mark" aria-hidden /><span className="check-text">{children}</span></label>;
}
