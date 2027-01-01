"use client";

import { useId, useState, type FormEvent } from "react";
import { ChoiceField, DateField, dayPicks, MoreFields } from "@/components/common/fields";
import { Modal } from "@/components/common/Modal";
import { RepeatFields, ScopeField, type SaveOptions } from "@/components/common/RepeatFields";
import { getLocalDateString } from "@/lib/date";
import { categoryChoices, defaultCategory } from "@/lib/preferences";
import { usePreferences } from "@/lib/usePreferences";
import type { Priority, Task } from "@/lib/types";

export interface TaskDraft {
  title: string;
  description: string;
  category: string;
  priority: Priority;
  dueDate: string;
  dueTime: string;
}

interface TaskDialogProps {
  task: Task | null;
  defaultDate: string;
  onClose: () => void;
  /** Resolves to an error message to show in the form, or null on success. */
  onSave: (draft: TaskDraft, options: SaveOptions) => Promise<string | null>;
  onDelete?: () => void;
  /** Steps of a goal are single tasks. */
  repeatable?: boolean;
}

export function TaskDialog({ task, defaultDate, onClose, onSave, onDelete, repeatable = true }: TaskDialogProps) {
  const id = useId();
  const { categories: known, colorOf } = usePreferences();
  const [draft, setDraft] = useState<TaskDraft>(() => ({
    title: task?.title ?? "",
    description: task?.description ?? "",
    category: task?.category ?? defaultCategory(known.map((item) => item.name), "개인"),
    priority: task?.priority ?? "medium",
    dueDate: task?.dueDate || defaultDate,
    dueTime: task?.dueTime?.slice(0, 5) ?? "",
  }));
  const [options, setOptions] = useState<SaveOptions>({ repeat: { rule: "none", until: "" }, scope: "one" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const update = <K extends keyof TaskDraft>(key: K, value: TaskDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const categories = categoryChoices(known, draft.category);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.title.trim()) { setError("제목을 입력해주세요."); return; }
    if (!draft.dueDate) { setError("마감일을 선택해주세요."); return; }
    if (options.repeat.rule !== "none" && options.repeat.until <= draft.dueDate) { setError("반복이 끝나는 날은 마감일보다 늦어야 해요."); return; }
    setSaving(true);
    const message = await onSave({ ...draft, title: draft.title.trim(), description: draft.description.trim() }, options);
    setSaving(false);
    if (message) setError(message);
  };

  return <Modal open title={task ? "할 일 수정" : "새 할 일"} onClose={onClose}>
    <form className="form-grid" onSubmit={submit} noValidate>
      <div className="field field-title"><label htmlFor={`${id}-title`}>제목</label><input id={`${id}-title`} className="input" value={draft.title} maxLength={100} onChange={(event) => update("title", event.target.value)} placeholder="할 일 입력" /></div>
      <DateField label="마감일" value={draft.dueDate} onChange={(value) => update("dueDate", value)} picks={dayPicks(getLocalDateString())} />
      <ChoiceField label="카테고리" value={draft.category} onChange={(value) => update("category", value)} options={categories.map((name) => ({ value: name, label: name, hl: colorOf(name) }))} />
      <MoreFields label={repeatable && !task?.seriesId ? "반복, 시간, 우선순위, 메모" : "시간, 우선순위, 메모"} filled={Boolean(task?.dueTime || task?.description || (task && task.priority !== "medium"))}>
        {repeatable && !task?.seriesId && <RepeatFields start={draft.dueDate} value={options.repeat} onChange={(repeat) => setOptions((current) => ({ ...current, repeat }))} />}
        <div className="field"><label htmlFor={`${id}-time`}>마감 시간</label><input id={`${id}-time`} type="time" className="input" value={draft.dueTime} onChange={(event) => update("dueTime", event.target.value)} /></div>
        <ChoiceField label="우선순위" value={draft.priority} onChange={(value) => update("priority", value as Priority)} options={[{ value: "high", label: "높음" }, { value: "medium", label: "보통" }, { value: "low", label: "낮음" }]} />
        <div className="field"><label htmlFor={`${id}-memo`}>메모</label><textarea id={`${id}-memo`} className="input" rows={3} value={draft.description} onChange={(event) => update("description", event.target.value)} /></div>
      </MoreFields>
      {repeatable && task?.seriesId && <ScopeField value={options.scope} onChange={(scope) => setOptions((current) => ({ ...current, scope }))} />}
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions">
        {onDelete && <button type="button" className="button danger form-delete" onClick={onDelete}>삭제</button>}
        <button type="button" className="button" onClick={onClose}>취소</button>
        <button type="submit" className="button primary" disabled={saving}>{saving ? "저장 중…" : "저장"}</button>
      </div>
    </form>
  </Modal>;
}
