import type { CombinationPlan } from "./combine.ts";

/** ZETAの登録名に使える長さ */
export const TITLE_LIMIT = 20;
export type TitleStatus = "ok" | "too_long" | "duplicate";
export type StillTitle = { text: string; manual: boolean; length: number; status: TitleStatus[]; valid: boolean; shortened: boolean };

/**
 * 文字数。絵文字などは、数え方がサービスによって1字にも2字にもなるため、多いほう（UTF-16）で数える。
 * ふつうの日本語では、見た目の文字数と同じ。
 */
export const titleLength = (text: string) => text.length;
/** サロゲートペアの途中で切らないように縮める */
const cut = (text: string, max: number) => { let out = ""; for (const ch of text) { if (out.length + ch.length > max) break; out += ch; } return out.trimEnd(); };
/** 全角・半角の括弧や空白の違いだけなら、同じタイトルとみなす */
const same = (text: string) => text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * 全件のタイトルを決める。
 * - 自動のタイトルは、必ず20字以内で、ほかと重ならない（重なるときは番号を付ける）
 * - 手で直したタイトルは変えない。20字を超える・重なるときは status で知らせ、有効なタイトルと区別する
 */
export function buildTitles(plan: CombinationPlan, manualTitles: Record<string, string>): Map<string, StillTitle> {
  const out = new Map<string, StillTitle>();
  const rows = plan.groups.flatMap((g) => g.combinations).filter((c) => !c.excluded);
  const manual = new Map<string, string>(), counts = new Map<string, number>();
  for (const row of rows) {
    const text = manualTitles[row.key]?.replace(/\s+/g, " ").trim();
    if (!text) continue;
    manual.set(row.key, text);
    counts.set(same(text), (counts.get(same(text)) || 0) + 1);
  }
  const used = new Set(counts.keys());
  for (const row of rows) {
    const typed = manual.get(row.key);
    if (typed) {
      const status: TitleStatus[] = [];
      if (titleLength(typed) > TITLE_LIMIT) status.push("too_long");
      if ((counts.get(same(typed)) || 0) > 1) status.push("duplicate");
      out.set(row.key, { text: typed, manual: true, length: titleLength(typed), status, valid: !status.length, shortened: false });
      continue;
    }
    const conditions = [row.weatherLabel, row.timeLabel].filter(Boolean).join("・"), suffix = conditions ? `（${conditions}）` : "";
    const name = (row.item.name.replace(/\s+/g, " ").trim() || row.facility.short || row.facility.ja);
    // 番号は施設名のすぐ後ろ（例：書斎2（雨・夜））。同じ施設を複製したとき、全バリエーションで番号がそろう
    const make = (n: number) => { const tail = `${n > 1 ? n : ""}${suffix}`; return `${cut(name, TITLE_LIMIT - tail.length)}${tail}`; };
    let n = 1;
    while (used.has(same(make(n)))) n += 1;
    const text = make(n);
    used.add(same(text));
    out.set(row.key, { text, manual: false, length: titleLength(text), status: [], valid: true, shortened: !text.startsWith(name) });
  }
  return out;
}
