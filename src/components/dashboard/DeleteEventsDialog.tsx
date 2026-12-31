"use client";

import { useState } from "react";
import { Modal } from "@/components/common/Modal";
import { formatKoreanDateLabel } from "@/lib/date";
import type { CalendarEvent } from "@/lib/types";

interface DeleteEventsDialogProps {
  events: CalendarEvent[];
  onClose: () => void;
  /** Deletes the chosen events; resolves to an error message, or null when they are gone. */
  onDelete: (events: CalendarEvent[]) => Promise<string | null>;
}

function when(event: CalendarEvent) {
  const days = [event.date, ...(event.endDate ? [event.endDate] : [])].map((date) => `${date.slice(0, 4)}년 ${formatKoreanDateLabel(date)}`).join(" ~ ");
  return event.startTime ? `${days} ${event.startTime.slice(0, 5)}` : days;
}

/** Shown when a delete request fits several events. Nothing is ticked at first, so nothing goes by accident. */
export function DeleteEventsDialog({ events, onClose, onDelete }: DeleteEventsDialogProps) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const all = chosen.length === events.length;

  const remove = async () => {
    if (!chosen.length || busy) return;
    setBusy(true);
    setError("");
    const problem = await onDelete(events.filter((event) => chosen.includes(event.id)));
    if (!problem) return;
    setBusy(false);
    setError(problem);
  };

  return <Modal open title="삭제할 일정 선택" onClose={onClose}>
    <div className="form-grid">
      <p className="organize-source">비슷한 일정이 {events.length}개 있어요. 삭제할 일정을 선택하세요.</p>
      <label className="delete-choice delete-all"><input type="checkbox" checked={all} disabled={busy} onChange={() => setChosen(all ? [] : events.map((event) => event.id))} /><span>모두 선택</span></label>
      <ul className="organize-list" aria-label="삭제할 수 있는 일정">
        {events.map((event) => <li key={event.id} className="organize-item">
          <label className="delete-choice">
            <input type="checkbox" checked={chosen.includes(event.id)} disabled={busy} onChange={() => setChosen((current) => current.includes(event.id) ? current.filter((id) => id !== event.id) : [...current, event.id])} />
            <span><strong>{event.title}</strong><small>{when(event)}</small></span>
          </label>
        </li>)}
      </ul>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="button" onClick={onClose}>취소</button>
        <button type="button" className="button primary" disabled={!chosen.length || busy} onClick={remove}>{busy ? "삭제 중…" : `${chosen.length}개 삭제`}</button>
      </div>
    </div>
  </Modal>;
}
