"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { Icon } from "@/components/common/Icon";
import { getCalendarRange, getDateRangeStrings, shiftMonth, type CalendarView } from "@/lib/calendar";
import { addDaysToDateString, getLocalDateString } from "@/lib/date";
import { eventCoversDate, eventLastDate, fetchEventsOverlapping, layoutSpans, type EventSpan } from "@/lib/events";
import { createClient } from "@/lib/supabase/client";
import type { CalendarEvent, Priority, Task, TaskStatus } from "@/lib/types";

const VIEW_STORAGE_KEY = "focus-hub:calendar-view:v1";
const VIEW_CHANGE_EVENT = "focus-hub:calendar-view-changed";
const weekLabels = ["월", "화", "수", "목", "금", "토", "일"];
const monthLabels = ["일", "월", "화", "수", "목", "금", "토"];
/** More tasks than this on one day fold behind a button in the day list. */
const DAY_TASK_FOLD = 3;
/** Items a day shows in the phone week view before "+N"; keep in step with the nth-of-type rule in dashboard.css. */
const WEEK_PHONE_LIMIT = 3;
/** Lines shown in a month cell before "+N". */
const MONTH_SLOTS = 2;

interface CalendarData {
  events: CalendarEvent[];
  tasks: Task[];
}

function shortDate(date: string) {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
}

function eventTime(event: CalendarEvent) {
  const start = event.startTime.slice(0, 5);
  const end = event.endTime.slice(0, 5);
  if (event.endDate) {
    const from = `${shortDate(event.date)}${start ? ` ${start}` : ""}`;
    const to = `${shortDate(eventLastDate(event))}${end ? ` ${end}` : ""}`;
    return `${from} – ${to}`;
  }
  if (start && end) return `${start} – ${end}`;
  if (start) return start;
  if (end) return `종료 ${end}`;
  return "시간 미정";
}

/** Places one bar over the days it covers in a week row. */
function spanStyle(span: EventSpan) {
  return { "--start": span.start, "--days": span.end - span.start + 1, "--lane": span.lane } as CSSProperties;
}

function spanClass(span: EventSpan) {
  return `${span.continuesBefore ? " continues-before" : ""}${span.continuesAfter ? " continues-after" : ""}`;
}

/** Lines to leave free in a day so its own items start below the bars crossing it. */
function lanesOn(spans: EventSpan[], index: number) {
  return spans.reduce((lanes, span) => span.start <= index && index <= span.end ? Math.max(lanes, span.lane + 1) : lanes, 0);
}

function rangeKey(view: CalendarView, start: string, end: string) {
  return `${view}:${start}:${end}`;
}

function dateNumber(date: string) {
  return Number(date.slice(8));
}

function subscribeToView(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(VIEW_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(VIEW_CHANGE_EVENT, callback);
  };
}

function getViewSnapshot(): CalendarView {
  return window.localStorage.getItem(VIEW_STORAGE_KEY) === "month" ? "month" : "week";
}

function getServerViewSnapshot(): CalendarView {
  return "week";
}

interface WeeklyCalendarProps {
  events?: CalendarEvent[];
  /** The next events after today, listed under today's own. */
  upcoming?: CalendarEvent[];
  tasks?: Task[];
  timeZone?: string;
  /** Bump to refetch the visible range after a save elsewhere on the page. */
  version?: number;
  onAddEvent?: (date: string) => void;
  onOpenEvent?: (event: CalendarEvent) => void;
  onOpenTask?: (task: Task) => void;
}

export function WeeklyCalendar({ events: initialEvents = [], upcoming = [], tasks: initialTasks = [], timeZone, version = 0, onAddEvent, onOpenEvent, onOpenTask }: WeeklyCalendarProps) {
  const today = getLocalDateString(timeZone);
  const initialRange = getCalendarRange(today, "week");
  const cache = useRef(new Map<string, CalendarData>([[rangeKey("week", initialRange.start, initialRange.end), { events: initialEvents, tasks: initialTasks }]]));
  const requestId = useRef(0);
  const loadedVersion = useRef(version);
  const view = useSyncExternalStore(subscribeToView, getViewSnapshot, getServerViewSnapshot);
  const supabase = useMemo(() => createClient(), []);
  const [selectedDate, setSelectedDate] = useState(today);
  const [data, setData] = useState<CalendarData>({ events: initialEvents, tasks: initialTasks });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(() => supabase ? "" : "캘린더 연결 설정을 확인해주세요.");
  const [authVersion, setAuthVersion] = useState(0);

  const range = useMemo(() => getCalendarRange(selectedDate, view), [selectedDate, view]);
  const dates = useMemo(() => getDateRangeStrings(range), [range]);
  const currentMonth = selectedDate.slice(0, 7);

  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        cache.current.clear();
        setData({ events: [], tasks: [] });
      }
      if (event === "SIGNED_IN") setAuthVersion((current) => current + 1);
    });
    return () => subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    // A newer version means data changed elsewhere: drop every cached range, keep showing the old data while refetching.
    const refreshing = loadedVersion.current !== version;
    if (refreshing) {
      loadedVersion.current = version;
      cache.current.clear();
    }
    const key = rangeKey(view, range.start, range.end);
    const currentRequest = ++requestId.current;
    const cached = cache.current.get(key);
    if (cached) {
      setData(cached);
      setError("");
      setLoading(false);
      return;
    }

    if (!supabase) return;
    setLoading(true);
    setError("");
    if (!refreshing) setData({ events: [], tasks: [] });

    void (async () => {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) throw authError ?? new Error("Not authenticated");
      const userId = authData.user.id;
      const [eventsResult, tasksResult] = await Promise.all([
        fetchEventsOverlapping(supabase, userId, range.start, range.end),
        supabase.from("tasks").select("id,title,description,status,priority,category,due_date,due_time,project_id").eq("user_id", userId).gte("due_date", range.start).lte("due_date", range.end).order("due_date").order("due_time", { nullsFirst: false }),
      ]);
      if (eventsResult.error) throw eventsResult.error;
      if (tasksResult.error) throw tasksResult.error;
      const nextData: CalendarData = {
        events: eventsResult.events,
        tasks: (tasksResult.data ?? []).map((row): Task => ({ id: row.id, title: row.title, description: row.description, status: row.status as TaskStatus, priority: row.priority as Priority, category: row.category, dueDate: row.due_date, dueTime: row.due_time ?? undefined, projectId: row.project_id ?? undefined })),
      };
      if (currentRequest !== requestId.current) return;
      cache.current.set(key, nextData);
      setData(nextData);
    })().catch((queryError: unknown) => {
      if (currentRequest !== requestId.current) return;
      console.error("Failed to load calendar range", queryError);
      setError("이 기간의 일정과 할 일을 불러오지 못했습니다.");
    }).finally(() => {
      if (currentRequest === requestId.current) setLoading(false);
    });
  }, [authVersion, range.end, range.start, supabase, view, version]);

  const tasksById = useMemo(() => new Map(data.tasks.map((task) => [task.id, task])), [data.tasks]);
  const itemsByDate = useMemo(() => {
    const linkedTaskIds = new Set(data.events.map((event) => event.sourceTaskId).filter(Boolean));
    const result = new Map<string, { events: CalendarEvent[]; tasks: Task[] }>();
    for (const date of dates) result.set(date, { events: [], tasks: [] });
    for (const event of data.events) {
      for (const date of dates) if (eventCoversDate(event, date)) result.get(date)?.events.push(event);
    }
    for (const task of data.tasks) {
      if (!linkedTaskIds.has(task.id)) result.get(task.dueDate)?.tasks.push(task);
    }
    // Multi-day events first, then other events, then events made from tasks, so tasks never crowd out an event.
    const rank = (event: CalendarEvent) => event.endDate ? 0 : event.sourceTaskId ? 2 : 1;
    for (const items of result.values()) items.events.sort((a, b) => rank(a) - rank(b));
    return result;
  }, [data.events, data.tasks, dates]);
  /** Each calendar row with its multi-day events, drawn once per row instead of once per day. */
  const weeks = useMemo(() => Array.from({ length: dates.length / 7 }, (_, index) => {
    const days = dates.slice(index * 7, index * 7 + 7);
    return { days, spans: layoutSpans(data.events, days) };
  }), [data.events, dates]);

  const selectedItems = itemsByDate.get(selectedDate) ?? { events: [], tasks: [] };
  // In the day list, real events stay visible; tasks (and task-linked events) fold behind a button when there are many.
  const [tasksOpenFor, setTasksOpenFor] = useState<string | null>(null);
  const dayEvents = selectedItems.events.filter((event) => !event.sourceTaskId);
  const dayTaskCount = selectedItems.events.length - dayEvents.length + selectedItems.tasks.length;
  const foldTasks = dayTaskCount > DAY_TASK_FOLD && tasksOpenFor !== selectedDate;
  const setCalendarView = useCallback((nextView: CalendarView) => {
    window.localStorage.setItem(VIEW_STORAGE_KEY, nextView);
    window.dispatchEvent(new Event(VIEW_CHANGE_EVENT));
  }, []);
  const move = useCallback((amount: number) => {
    setSelectedDate((current) => view === "week" ? addDaysToDateString(current, amount * 7) : shiftMonth(current, amount));
  }, [view]);
  /** Task-linked events are edited through their task. */
  const openEvent = (event: CalendarEvent) => {
    if (event.sourceTaskId) {
      const task = tasksById.get(event.sourceTaskId);
      if (task) onOpenTask?.(task);
      return;
    }
    onOpenEvent?.(event);
  };

  const title = view === "week"
    ? `${Number(range.start.slice(5, 7))}월 ${dateNumber(range.start)}일 – ${Number(range.end.slice(5, 7))}월 ${dateNumber(range.end)}일`
    : new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${selectedDate}T12:00:00Z`));
  const selectedLabel = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "long", timeZone: "UTC" }).format(new Date(`${selectedDate}T12:00:00Z`));

  return <section className={`card card-pad weekly-card calendar-card calendar-${view}`} aria-busy={loading}>
    <div className="calendar-header">
      <div><h2 className="card-title">캘린더</h2><span className="card-meta">{title}</span></div>
      <div className="calendar-header-actions">
        <div className="calendar-segmented" role="group" aria-label="캘린더 보기">
          <button type="button" className={view === "week" ? "active" : ""} aria-pressed={view === "week"} onClick={() => setCalendarView("week")}>주간</button>
          <button type="button" className={view === "month" ? "active" : ""} aria-pressed={view === "month"} onClick={() => setCalendarView("month")}>월간</button>
        </div>
        {onAddEvent && <button type="button" className="button primary calendar-add" onClick={() => onAddEvent(selectedDate)}><Icon name="plus" />일정 추가</button>}
      </div>
    </div>
    <div className="calendar-navigation">
      <button type="button" aria-label={view === "week" ? "이전 주" : "이전 달"} onClick={() => move(-1)}><Icon name="chevron-left" /></button>
      <button type="button" className="calendar-today" onClick={() => setSelectedDate(today)}>오늘</button>
      <button type="button" aria-label={view === "week" ? "다음 주" : "다음 달"} onClick={() => move(1)}><Icon name="chevron-right" /></button>
    </div>
    {error ? <p className="calendar-message" role="alert">{error}</p> : null}
    {view === "week" ? <div className="week-grid" role="group" aria-label={title}>
      {dates.map((date, index) => {
        const items = itemsByDate.get(date) ?? { events: [], tasks: [] };
        const single = items.events.filter((event) => !event.endDate).length;
        return <div key={date} className={`day-column${date === today ? " today" : ""}${date === selectedDate ? " selected" : ""}`}>
          <button type="button" className="day-head" aria-label={`${date} 선택`} aria-pressed={date === selectedDate} onClick={() => setSelectedDate(date)} onDoubleClick={() => onAddEvent?.(date)}><span>{weekLabels[index]}</span><b>{dateNumber(date)}</b></button>
          <div className="day-events">
            {lanesOn(weeks[0].spans, index) > 0 && <span className="week-bar-space" style={{ "--lanes": lanesOn(weeks[0].spans, index) } as CSSProperties} aria-hidden="true" />}
            {items.events.filter((event) => !event.endDate).map((event) => <button type="button" key={`event-${event.id}`} className={`event-block cat-${event.category}`} onClick={() => openEvent(event)}><strong>{event.title}</strong><span>{eventTime(event)}</span></button>)}
            {items.tasks.map((task) => <button type="button" key={`task-${task.id}`} className={`event-block calendar-task${task.status === "done" ? " done" : ""}`} onClick={() => onOpenTask?.(task)}><strong>{task.title}</strong><span>{task.status === "done" ? "완료" : task.dueTime?.slice(0, 5) || "할 일"}</span></button>)}
            {single + items.tasks.length > WEEK_PHONE_LIMIT && <span className="week-more" aria-hidden="true">+{single + items.tasks.length - WEEK_PHONE_LIMIT}</span>}
          </div>
        </div>;
      })}
      {weeks[0].spans.map((span) => <button type="button" key={span.event.id} className={`event-block week-bar cat-${span.event.category}${spanClass(span)}`} style={spanStyle(span)} onClick={() => openEvent(span.event)}><strong>{span.event.title}</strong><span>{eventTime(span.event)}</span></button>)}
    </div> : <div className="month-calendar" role="group" aria-label={title}>
      <div className="month-weekdays" aria-hidden="true">{monthLabels.map((label) => <span key={label}>{label}</span>)}</div>
      <div className="month-grid">
        {weeks.map(({ days, spans }) => <div key={days[0]} className="month-week">{days.map((date, index) => {
          const items = itemsByDate.get(date) ?? { events: [], tasks: [] };
          const count = items.events.length + items.tasks.length;
          const bars = spans.filter((span) => span.lane < MONTH_SLOTS && span.start <= index && index <= span.end);
          const lanes = lanesOn(bars, index);
          const dayOnly = items.events.filter((event) => !event.endDate).slice(0, MONTH_SLOTS - lanes);
          const dayTasks = items.tasks.slice(0, MONTH_SLOTS - lanes - dayOnly.length);
          const hidden = count - bars.length - dayOnly.length - dayTasks.length;
          const outside = date.slice(0, 7) !== currentMonth;
          return <button key={date} type="button" className={`month-day${outside ? " outside" : ""}${date === today ? " today" : ""}${date === selectedDate ? " selected" : ""}`} aria-label={`${date}${count ? `, 일정과 할 일 ${count}개` : ", 일정 없음"}`} aria-pressed={date === selectedDate} onClick={() => setSelectedDate(date)} onDoubleClick={() => onAddEvent?.(date)}>
            <span className="month-day-number">{dateNumber(date)}</span>
            <span className="month-day-items">
              {lanes > 0 ? <span className="month-bar-space" style={{ "--lanes": lanes } as CSSProperties} /> : null}
              {dayOnly.map((event) => <span key={`event-${event.id}`} className="month-item event">{event.title}</span>)}
              {dayTasks.map((task) => <span key={`task-${task.id}`} className="month-item task">{task.status === "done" ? "✓ " : ""}{task.title}</span>)}
              {hidden > 0 ? <span className="month-more">+{hidden}</span> : null}
            </span>
          </button>;
        })}
          {spans.filter((span) => span.lane < MONTH_SLOTS).map((span) => {
            const outside = days.slice(span.start, span.end + 1).every((date) => date.slice(0, 7) !== currentMonth);
            return <span key={span.event.id} className={`month-item month-bar${spanClass(span)}${outside ? " outside" : ""}`} style={spanStyle(span)} aria-hidden="true">{span.event.title}</span>;
          })}
        </div>)}
      </div>
    </div>}
    <div className="calendar-detail" aria-live="polite">
      <div className="calendar-detail-head">
        <div><strong>{selectedLabel}</strong>{loading ? <span>불러오는 중…</span> : <span>{selectedItems.events.length + selectedItems.tasks.length}개</span>}</div>
        {onAddEvent && <button type="button" className="detail-add" onClick={() => onAddEvent(selectedDate)}>+ 이 날에 일정 추가</button>}
      </div>
      <div className="calendar-detail-list">
        {(foldTasks ? dayEvents : selectedItems.events).map((event) => <button type="button" key={`detail-event-${event.id}`} className="calendar-detail-item" onClick={() => openEvent(event)}><i className={`detail-marker ${event.sourceTaskId ? "task" : "event"}`} /><span><b>{event.title}</b><small>{eventTime(event)} · {event.sourceTaskId ? "할 일" : event.category}</small></span></button>)}
        {!foldTasks && selectedItems.tasks.map((task) => <button type="button" key={`detail-task-${task.id}`} className="calendar-detail-item" onClick={() => onOpenTask?.(task)}><i className="detail-marker task" /><span><b>{task.title}</b><small>{task.status === "done" ? "완료한 할 일" : `${task.dueTime?.slice(0, 5) || "시간 미정"} · 할 일`}</small></span></button>)}
        {dayTaskCount > DAY_TASK_FOLD && <button type="button" className="calendar-fold" aria-expanded={!foldTasks} onClick={() => setTasksOpenFor(foldTasks ? selectedDate : null)}>{foldTasks ? `할 일 ${dayTaskCount}개 보기` : "할 일 접기"}</button>}
        {selectedDate === today && upcoming.map((event) => <button type="button" key={`upcoming-${event.id}`} className="calendar-detail-item upcoming" onClick={() => openEvent(event)}><i className="detail-marker event" /><span><b>{event.title}</b><small>{event.endDate ? eventTime(event) : `${shortDate(event.date)}${event.startTime ? ` ${event.startTime.slice(0, 5)}` : ""}`}</small></span></button>)}
        {!loading && selectedItems.events.length === 0 && selectedItems.tasks.length === 0 ? <p>이 날은 비어 있어요. 날짜를 두 번 누르거나 위 버튼으로 일정을 추가하세요.</p> : null}
      </div>
    </div>
  </section>;
}
