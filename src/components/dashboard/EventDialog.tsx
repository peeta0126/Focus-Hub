"use client";

import { useId, useState, type FormEvent } from "react";
import { ChoiceField, MoreFields } from "@/components/common/fields";
import { Modal } from "@/components/common/Modal";
import { RepeatFields, ScopeField, type SaveOptions } from "@/components/common/RepeatFields";
import { DEFAULT_EVENT_CATEGORY, type EventInput } from "@/lib/events";
import { categoryChoices, defaultCategory } from "@/lib/preferences";
import { usePreferences } from "@/lib/usePreferences";
import type { CalendarEvent } from "@/lib/types";

interface EventDialogProps {
  event: CalendarEvent | null;
  defaultDate: string;
  onClose: () => void;
  /** Resolves to an error message to show in the form, or null on success. */
  onSave: (input: EventInput, options: SaveOptions) => Promise<string | null>;
  onDelete?: () => void;
}

export function EventDialog({ event, defaultDate, onClose, onSave, onDelete }: EventDialogProps) {
  const id = useId();
  const { categories, colorOf } = usePreferences();
  const [draft, setDraft] = useState<EventInput>(() => ({
    title: event?.title ?? "",
    description: event?.description ?? "",
    date: event?.date ?? defaultDate,
    endDate: event?.endDate ?? event?.date ?? defaultDate,
    startTime: event?.startTime.slice(0, 5) ?? "",
    endTime: event?.endTime.slice(0, 5) ?? "",
    category: event?.category ?? defaultCategory(categories.map((item) => item.name), DEFAULT_EVENT_CATEGORY),
  }));
  const [options, setOptions] = useState<SaveOptions>({ repeat: { rule: "none", until: "" }, scope: "one" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const update = <K extends keyof EventInput>(key: K, value: EventInput[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const setStartDate = (value: string) => setDraft((current) => ({ ...current, date: value, endDate: !current.endDate || current.endDate < value ? value : current.endDate }));
  const multiDay = Boolean(draft.endDate && draft.endDate > draft.date);

  const submit = async (formEvent: FormEvent<HTMLFormElement>) => {
    formEvent.preventDefault();
    if (!draft.title.trim()) { setError("일정 이름을 입력해주세요."); return; }
    if (!draft.date) { setError("시작일을 선택해주세요."); return; }
    if (draft.endDate && draft.endDate < draft.date) { setError("종료일은 시작일과 같거나 이후여야 해요."); return; }
    if (!multiDay && draft.startTime && draft.endTime && draft.endTime <= draft.startTime) { setError("종료 시간은 시작 시간보다 늦어야 해요."); return; }
    if (options.repeat.rule !== "none" && options.repeat.until <= draft.date) { setError("반복이 끝나는 날은 시작일보다 늦어야 해요."); return; }
    setSaving(true);
    const message = await onSave(draft, options);
    setSaving(false);
    if (message) setError(message);
  };

  return <Modal open title={event ? "일정 수정" : "새 일정"} onClose={onClose}>
    <form className="form-grid" onSubmit={submit} noValidate>
      <div className="field field-title"><label htmlFor={`${id}-title`}>일정 이름</label><input id={`${id}-title`} className="input" value={draft.title} maxLength={100} onChange={(change) => update("title", change.target.value)} placeholder="일정 이름 입력" /></div>
      <div className="form-row-2">
        <div className="field"><label htmlFor={`${id}-start`}>시작일</label><input id={`${id}-start`} type="date" className="input" value={draft.date} onChange={(change) => setStartDate(change.target.value)} /></div>
        <div className="field"><label htmlFor={`${id}-end`}>종료일</label><input id={`${id}-end`} type="date" className="input" value={draft.endDate} min={draft.date} onChange={(change) => update("endDate", change.target.value)} /></div>
      </div>
      <div className="form-row-2">
        <div className="field"><label htmlFor={`${id}-start-time`}>{multiDay ? "첫날 시작 시간" : "시작 시간"} <small>(선택)</small></label><input id={`${id}-start-time`} type="time" className="input" value={draft.startTime} onChange={(change) => update("startTime", change.target.value)} /></div>
        <div className="field"><label htmlFor={`${id}-end-time`}>{multiDay ? "마지막 날 종료 시간" : "종료 시간"} <small>(선택)</small></label><input id={`${id}-end-time`} type="time" className="input" value={draft.endTime} onChange={(change) => update("endTime", change.target.value)} /></div>
      </div>
      <ChoiceField label="카테고리" value={draft.category} onChange={(value) => update("category", value)} options={categoryChoices(categories, draft.category).map((name) => ({ value: name, label: name, hl: colorOf(name) }))} />
      <MoreFields label={event?.seriesId ? "메모" : "반복, 메모"} filled={Boolean(event?.description)}>
        {!event?.seriesId && <RepeatFields start={draft.date} value={options.repeat} onChange={(repeat) => setOptions((current) => ({ ...current, repeat }))} />}
        <div className="field"><label htmlFor={`${id}-memo`}>메모</label><textarea id={`${id}-memo`} className="input" rows={3} value={draft.description} onChange={(change) => update("description", change.target.value)} /></div>
      </MoreFields>
      {event?.seriesId && <ScopeField value={options.scope} onChange={(scope) => setOptions((current) => ({ ...current, scope }))} />}
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions">
        {onDelete && <button type="button" className="button danger form-delete" onClick={onDelete}>삭제</button>}
        <button type="button" className="button" onClick={onClose}>취소</button>
        <button type="submit" className="button primary" disabled={saving}>{saving ? "저장 중…" : "저장"}</button>
      </div>
    </form>
  </Modal>;
}
