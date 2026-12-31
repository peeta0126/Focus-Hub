"use client";

import { useState, type FormEvent } from "react";
import { formatKoreanDateLabel } from "@/lib/date";
import { eventTime } from "@/lib/events";
import { PRIORITY_ORDER } from "@/lib/tasks";
import type { CalendarEvent, Task } from "@/lib/types";
import { usePreferences } from "@/lib/usePreferences";
import { TaskRow, type TaskActions } from "./TaskRow";

interface DayPanelProps extends TaskActions {
  /** The day picked in the calendar. */
  date: string;
  today: string;
  /** Events of that day, without the ones made from tasks. */
  events: CalendarEvent[];
  /** Tasks due that day, finished or not. */
  tasks: Task[];
  /** The next events after today, listed under today's own. */
  upcoming: CalendarEvent[];
  loading: boolean;
  failed: boolean;
  /** Resolves to true when the task was saved, so the input can be cleared. */
  onQuickAdd: (title: string) => Promise<boolean>;
  onAddEvent: () => void;
  onOpenEvent: (event: CalendarEvent) => void;
}

/** What was done and what was not on the day picked in the calendar. */
export function DayPanel({ date, today, events, tasks, upcoming, loading, failed, onQuickAdd, onAddEvent, onOpenEvent, ...actions }: DayPanelProps) {
  const { colorOf } = usePreferences();
  const [title, setTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const open = tasks.filter((task) => task.status !== "done").sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
  const done = tasks.filter((task) => task.status === "done");
  const empty = !events.length && !tasks.length;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = title.trim();
    if (!value || adding) return;
    setAdding(true);
    const saved = await onQuickAdd(value);
    setAdding(false);
    if (saved) setTitle("");
  };

  const eventRow = (event: CalendarEvent, next = false) => <button type="button" key={event.id} data-hl={colorOf(event.category)} className={`calendar-detail-item${next ? " upcoming" : ""}`} onClick={() => onOpenEvent(event)}>
    <i className="detail-marker" /><span><b>{event.title}</b><small>{eventTime(event, next)}</small></span>
  </button>;

  return <section className="card card-pad tasks-card">
    <div className="card-header">
      <div><h2 className="card-title">{formatKoreanDateLabel(date)}</h2><span className="card-meta">{tasks.length ? `할 일 ${tasks.length}개 중 ${done.length}개 완료` : "할 일 없음"}</span></div>
      <button type="button" className="card-action" onClick={onAddEvent}>+ 이 날에 일정 추가</button>
    </div>
    <form className="task-quick-add" onSubmit={submit}>
      <input className="input" value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} placeholder="이 날 할 일 입력" aria-label="새 할 일 제목" />
      <button type="submit" className="button primary" disabled={!title.trim() || adding}>추가</button>
    </form>
    <div className="day-list" aria-live="polite">
      {events.length > 0 && <div className="day-section"><h3>일정</h3><div className="calendar-detail-list">{events.map((event) => eventRow(event))}</div></div>}
      {open.length > 0 && <div className="day-section"><h3>{date < today ? "안 한 일" : "할 일"} <span>{open.length}</span></h3>{open.map((task) => <TaskRow key={task.id} task={task} today={today} {...actions} />)}</div>}
      {done.length > 0 && <div className="day-section"><h3>한 일 <span>{done.length}</span></h3>{done.map((task) => <TaskRow key={task.id} task={task} today={today} {...actions} />)}</div>}
      {empty && <p className="day-empty">{loading ? "불러오는 중…" : failed ? "이 날의 기록을 불러오지 못했어요." : "이 날은 비어 있어요."}</p>}
      {date === today && upcoming.length > 0 && <div className="day-section"><h3>다가오는 일정</h3><div className="calendar-detail-list">{upcoming.map((event) => eventRow(event, true))}</div></div>}
    </div>
  </section>;
}
