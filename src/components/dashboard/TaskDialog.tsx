"use client";

import { useId, useState, type FormEvent } from "react";
import { Modal } from "@/components/common/Modal";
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
  onSave: (draft: TaskDraft) => Promise<string | null>;
  onDelete?: () => void;
}

export function TaskDialog({ task, defaultDate, onClose, onSave, onDelete }: TaskDialogProps) {
  const id = useId();
  const { categories: known } = usePreferences();
  const [draft, setDraft] = useState<TaskDraft>(() => ({
    title: task?.title ?? "",
    description: task?.description ?? "",
    category: task?.category ?? defaultCategory(known.map((item) => item.name), "개인"),
    priority: task?.priority ?? "medium",
    dueDate: task?.dueDate || defaultDate,
    dueTime: task?.dueTime?.slice(0, 5) ?? "",
  }));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const update = <K extends keyof TaskDraft>(key: K, value: TaskDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const categories = categoryChoices(known, draft.category);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.title.trim()) { setError("제목을 입력해주세요."); return; }
    if (!draft.dueDate) { setError("마감일을 선택해주세요."); return; }
    setSaving(true);
    const message = await onSave({ ...draft, title: draft.title.trim(), description: draft.description.trim() });
    setSaving(false);
    if (message) setError(message);
  };

  return <Modal open title={task ? "할 일 수정" : "새 할 일"} onClose={onClose}>
    <form className="form-grid" onSubmit={submit} noValidate>
      <div className="field"><label htmlFor={`${id}-title`}>제목</label><input id={`${id}-title`} className="input" value={draft.title} maxLength={100} onChange={(event) => update("title", event.target.value)} placeholder="할 일 입력" /></div>
      <div className="form-row-2">
        <div className="field"><label htmlFor={`${id}-category`}>카테고리</label><select id={`${id}-category`} className="input" value={draft.category} onChange={(event) => update("category", event.target.value)}>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select></div>
        <div className="field"><label htmlFor={`${id}-priority`}>우선순위</label><select id={`${id}-priority`} className="input" value={draft.priority} onChange={(event) => update("priority", event.target.value as Priority)}><option value="high">높음</option><option value="medium">보통</option><option value="low">낮음</option></select></div>
      </div>
      <div className="form-row-2">
        <div className="field"><label htmlFor={`${id}-date`}>마감일</label><input id={`${id}-date`} type="date" className="input" value={draft.dueDate} onChange={(event) => update("dueDate", event.target.value)} /></div>
        <div className="field"><label htmlFor={`${id}-time`}>마감 시간 <small>(선택)</small></label><input id={`${id}-time`} type="time" className="input" value={draft.dueTime} onChange={(event) => update("dueTime", event.target.value)} /></div>
      </div>
      <div className="field"><label htmlFor={`${id}-memo`}>메모 <small>(선택)</small></label><textarea id={`${id}-memo`} className="input" rows={3} value={draft.description} onChange={(event) => update("description", event.target.value)} /></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions">
        {onDelete && <button type="button" className="button danger form-delete" onClick={onDelete}>삭제</button>}
        <button type="button" className="button" onClick={onClose}>취소</button>
        <button type="submit" className="button primary" disabled={saving}>{saving ? "저장 중…" : "저장"}</button>
      </div>
    </form>
  </Modal>;
}
