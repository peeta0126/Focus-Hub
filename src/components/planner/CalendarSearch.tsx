"use client";

import { useEffect, useState } from "react";
import { eventTime, mapEventRow } from "@/lib/events";
import { getSession } from "@/lib/session";
import { mapTaskRow } from "@/lib/tasks";
import type { CalendarEvent, Task } from "@/lib/types";

const RESULT_LIMIT = 30;

/** Finds events and tasks of any date. Everything is loaded once, when searching starts, and again after a change. */
export function CalendarSearch({ version, onOpenEvent, onOpenTask }: { version: number; onOpenEvent: (event: CalendarEvent) => void; onOpenTask: (task: Task) => void }) {
  const [query, setQuery] = useState("");
  const [data, setData] = useState<{ version: number; events: CalendarEvent[]; tasks: Task[] } | null>(null);
  const [error, setError] = useState("");
  const words = query.trim().toLowerCase();
  const needed = Boolean(words) && data?.version !== version;

  useEffect(() => {
    if (!needed) return;
    let current = true;
    void (async () => {
      const session = await getSession();
      if ("error" in session) { if (current) setError(session.error); return; }
      const [events, tasks] = await Promise.all([
        session.supabase.from("events").select("*").eq("user_id", session.userId).order("event_date", { ascending: false }),
        session.supabase.from("tasks").select("*").eq("user_id", session.userId).order("due_date", { ascending: false }),
      ]);
      if (!current) return;
      if (events.error || tasks.error) { console.error("Failed to search the calendar", events.error ?? tasks.error); setError("검색하지 못했어요. 다시 시도해주세요."); return; }
      setError("");
      setData({ version, events: events.data.map(mapEventRow).filter((event) => !event.sourceTaskId), tasks: tasks.data.map(mapTaskRow) });
    })();
    return () => { current = false; };
  }, [needed, version]);

  const fits = (item: { title: string; description?: string }) => `${item.title} ${item.description ?? ""}`.toLowerCase().includes(words);
  const found = words && data ? [
    ...data.events.filter(fits).map((event) => ({ id: event.id, title: event.title, date: event.date, when: eventTime(event, true), open: () => onOpenEvent(event) })),
    ...data.tasks.filter(fits).map((task) => ({ id: task.id, title: task.title, date: task.dueDate, when: `할 일 ${Number(task.dueDate.slice(5, 7))}/${Number(task.dueDate.slice(8))}`, open: () => onOpenTask(task) })),
  ].sort((a, b) => b.date.localeCompare(a.date)) : [];

  return <div className="calendar-search">
    <div className="search-wrap"><input className="input" aria-label="일정 검색" placeholder="일정 검색" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
    {words && <div className="card card-pad calendar-search-results" aria-live="polite">
      {error ? <p className="field-error">{error}</p> : !data ? <p className="day-empty">찾는 중…</p> : !found.length ? <p className="day-empty">맞는 일정이 없어요.</p>
        : <div className="calendar-detail-list">{found.slice(0, RESULT_LIMIT).map((item) => <button key={item.id} type="button" className="calendar-detail-item" onClick={item.open}><span><b>{item.title}</b><small>{item.date.slice(0, 4)}년 {item.when}</small></span></button>)}</div>}
    </div>}
  </div>;
}
