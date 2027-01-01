"use client";

import { useId, useState } from "react";
import { addDaysToDateString } from "@/lib/date";
import { defaultUntil, REPEAT_LIMIT, REPEAT_OPTIONS, repeatDates, type Repeat, type RepeatRule } from "@/lib/repeat";
import { ChoiceField } from "./fields";
import { Modal } from "./Modal";

/** How a saved change reaches the other repetitions. */
export type SeriesScope = "one" | "later";
export interface SaveOptions { repeat: Repeat; scope: SeriesScope }

/** "반복" with the day it ends; the number of repetitions is shown before saving. */
export function RepeatFields({ start, value, onChange }: { start: string; value: Repeat; onChange: (value: Repeat) => void }) {
  const id = useId();
  const count = repeatDates(start, value).length;
  return <div className="field-group">
    <ChoiceField label="반복" value={value.rule} onChange={(rule) => onChange({ rule: rule as RepeatRule, until: rule === "none" ? "" : value.until > start ? value.until : defaultUntil(start, rule as RepeatRule) })} options={REPEAT_OPTIONS} />
    {value.rule !== "none" && <div className="field"><label htmlFor={id}>언제까지 반복할까요?</label><input id={id} type="date" className="input" value={value.until} min={addDaysToDateString(start, 1)} onChange={(event) => onChange({ ...value, until: event.target.value })} /><small className="field-hint">{count}번 등록돼요.{count === REPEAT_LIMIT ? ` 한 번에 ${REPEAT_LIMIT}번까지 만들 수 있어요.` : ""}</small></div>}
  </div>;
}

export function ScopeField({ value, onChange }: { value: SeriesScope; onChange: (value: SeriesScope) => void }) {
  return <ChoiceField label="반복 중 어디까지 바꿀까요?" value={value} onChange={(next) => onChange(next as SeriesScope)} options={[{ value: "one", label: "이것만" }, { value: "later", label: "이후 모두" }]} />;
}

/** Asked instead of a yes/no question when the item repeats. */
export function SeriesDeleteDialog({ title, onClose, onDelete }: { title: string; onClose: () => void; onDelete: (scope: SeriesScope) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const run = async (scope: SeriesScope) => { setBusy(true); await onDelete(scope); setBusy(false); };
  return <Modal open title="반복 삭제" onClose={onClose}>
    <div className="form-grid">
      <p className="editor-hint">“{title}”은 반복으로 등록했어요. 어디까지 지울까요?</p>
      <div className="form-actions">
        <button type="button" className="button" disabled={busy} onClick={onClose}>취소</button>
        <button type="button" className="button danger" disabled={busy} onClick={() => void run("later")}>이후 모두</button>
        <button type="button" className="button primary" disabled={busy} onClick={() => void run("one")}>이것만</button>
      </div>
    </div>
  </Modal>;
}
