"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, type ReactNode } from "react";
import { SeriesDeleteDialog, type SaveOptions, type SeriesScope } from "@/components/common/RepeatFields";
import { Toast, type ToastTone } from "@/components/common/Toast";
import { getLocalDateString } from "@/lib/date";
import { deleteEventSeries, eventCoversDate, updateEventSeries, writeEvent, writeRepeatingEvent, type EventInput } from "@/lib/events";
import { getSession } from "@/lib/session";
import { defaultUntil, type Repeat } from "@/lib/repeat";
import { deleteTask, deleteTaskSeries, saveRepeatingTask, saveTask, saveTaskDraft as writeTaskDraft, setTaskStatus } from "@/lib/tasks";
import type { CalendarEvent, Task, TaskStatus } from "@/lib/types";
import { createUuid } from "@/lib/uuid";
import dynamic from "next/dynamic";
import { CalendarSearch } from "@/components/planner/CalendarSearch";
import { DayPanel } from "./DayPanel";
import { DeleteEventsDialog } from "./DeleteEventsDialog";
import { EventDialog } from "./EventDialog";
import { OrganizeDialog } from "./OrganizeDialog";
import { itemSaveTitle, type OrganizedItem, type OrganizeResponse } from "@/lib/organize";
import { SmartInput } from "./SmartInput";
import { CategoryEditor, type CategoryRenames } from "@/components/preferences/CategoryEditor";
import { defaultCategory } from "@/lib/preferences";
import { usePreferences } from "@/lib/usePreferences";
import { TaskDialog, type TaskDraft } from "./TaskDialog";
import { OpenTasks } from "./OpenTasks";
import { WeeklyCalendar, type CalendarSelection } from "./WeeklyCalendar";

type TaskEditor = { task: Task | null; defaultDate: string };
type EventEditor = { event: CalendarEvent | null; defaultDate: string };
type Notice = { message: string; tone: ToastTone; action?: { label: string; run: () => void } };
type SavedRow = { table: "tasks" | "events" | "notes"; ids: string[] };
type SeriesDelete = { event: CalendarEvent } | { task: Task };

const CalendarImportDialog = dynamic(() => import("@/components/planner/CalendarImportDialog").then((module) => module.CalendarImportDialog));

/** Up to this many plainly stated items are registered at once; more go through the review step. */
const DIRECT_LIMIT = 3;

function shortDate(date: string) {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
}

/** Says what was registered and when, so a misread date is noticed right away. */
function savedMessage(items: OrganizedItem[]) {
  if (items.length !== 1) return `${items.length}개를 등록했어요.`;
  const [item] = items;
  const kind = { task: "할 일", event: "일정", note: "메모" }[item.kind];
  const when = item.date ? ` (${shortDate(item.date)}${item.endDate ? `~${shortDate(item.endDate)}` : ""}${item.kind === "task" ? "까지" : ""}${item.startTime ? ` ${item.startTime}` : ""})` : "";
  const repeats = item.repeat && item.repeat !== "none" ? `, ${{ daily: "매일", weekly: "매주", monthly: "매달" }[item.repeat]} 반복` : "";
  return `${kind} 등록: ${itemSaveTitle(item)}${when}${repeats}`;
}

function deletedMessage(events: CalendarEvent[]) {
  if (events.length !== 1) return `일정 ${events.length}개를 삭제했어요.`;
  const [event] = events;
  return `일정 삭제: ${event.title} (${shortDate(event.date)}${event.endDate ? `~${shortDate(event.endDate)}` : ""})`;
}

interface DashboardPlanningProps {
  /** "calendar" shows the calendar, its day and a search, without the input bar and the task list. */
  page?: "home" | "calendar";
  /** Unfinished tasks of any date, oldest first. */
  initialTasks: Task[];
  /** `initialTasks` stops at the dashboard's limit. */
  moreTasks: boolean;
  events: CalendarEvent[];
  upcoming: CalendarEvent[];
  calendarTasks: Task[];
  timeZone: string;
  /** Nothing was ever written down: the input shows examples. */
  firstTime?: boolean;
  /** Cards beside the list of unfinished tasks. */
  children?: ReactNode;
}

/** Owns the dashboard's task list and calendar so both stay in sync without leaving the page. */
export function DashboardPlanning({ page = "home", initialTasks, moreTasks, events, upcoming, calendarTasks, timeZone, firstTime = false, children }: DashboardPlanningProps) {
  const today = getLocalDateString(timeZone);
  const { categories } = usePreferences();
  const [editingCategories, setEditingCategories] = useState(false);
  const [tasks, setTasks] = useState(initialTasks);
  const [day, setDay] = useState<CalendarSelection>({ date: today, events, tasks: calendarTasks, loading: false, failed: false });
  /** Checks made here, shown at once while the calendar still holds the older rows. */
  const [checks, setChecks] = useState<Record<string, TaskStatus>>({});
  const dayTasks = day.tasks.filter((task) => task.dueDate === day.date).map((task) => checks[task.id] ? { ...task, status: checks[task.id] } : task);
  const dayEvents = day.events.filter((event) => !event.sourceTaskId && eventCoversDate(event, day.date));
  const [taskEditor, setTaskEditor] = useState<TaskEditor | null>(null);
  const [eventEditor, setEventEditor] = useState<EventEditor | null>(null);
  const [review, setReview] = useState<OrganizeResponse | null>(null);
  const [importing, setImporting] = useState(false);
  /** Several events fit a delete request; the person picks which ones go. */
  const [deleteChoices, setDeleteChoices] = useState<CalendarEvent[] | null>(null);
  /** A repeating item was asked to be deleted; the person picks how far. */
  const [seriesDelete, setSeriesDelete] = useState<SeriesDelete | null>(null);
  /** Remounts the input bar, clearing it, once a reviewed text is dealt with. */
  const [inputKey, setInputKey] = useState(0);
  const [toast, setToast] = useState<Notice | null>(null);
  const [calendarVersion, setCalendarVersion] = useState(0);
  const notify = useCallback((message: string, tone: ToastTone = "success") => setToast({ message, tone }), []);
  const router = useRouter();
  /** Refetch the calendar and re-render server parts of the page (summary counts) after a change. */
  const refreshCalendar = useCallback(() => {
    setCalendarVersion((version) => version + 1);
    router.refresh();
  }, [router]);

  /** The card lists unfinished tasks only, so a finished task that was not shown stays hidden. */
  const putTask = (task: Task) => setTasks((current) => {
    const exists = current.some((item) => item.id === task.id);
    if (exists) return current.map((item) => item.id === task.id ? task : item);
    return task.status === "done" ? current : [task, ...current];
  });

  const quickAddTask = async (title: string) => {
    const task: Task = { id: createUuid(), title, description: "", status: "todo", priority: "medium", category: defaultCategory(categories.map((item) => item.name), "개인"), dueDate: day.date };
    setTasks((current) => [task, ...current]);
    const session = await getSession();
    const result = "error" in session ? { taskSaved: false, error: session.error } : await saveTask(session.supabase, session.userId, task, true);
    if (!result.taskSaved) {
      setTasks((current) => current.filter((item) => item.id !== task.id));
      notify(result.error ?? "할 일을 저장하지 못했습니다.", "error");
      return false;
    }
    refreshCalendar();
    notify(result.error ?? "할 일을 추가했어요.", result.error ? "error" : "success");
    return true;
  };

  const saveTaskDraft = async (draft: TaskDraft, options: SaveOptions) => {
    const editing = taskEditor?.task ?? null;
    const task: Task = { ...(editing ?? { id: createUuid(), status: "todo" as const }), ...draft, dueTime: draft.dueTime || undefined };
    const session = await getSession();
    if ("error" in session) return session.error;
    const result = await writeTaskDraft(session.supabase, session.userId, editing, task, options);
    if (!result.taskSaved) return result.error;
    // The list shows a repeating task once; its other repetitions are in the calendar.
    putTask(result.tasks.find((item) => item.id === task.id) ?? task);
    refreshCalendar();
    setTaskEditor(null);
    notify(result.error ?? (editing ? "할 일을 수정했어요." : "할 일을 추가했어요."), result.error ? "error" : "success");
    return null;
  };

  const removeTask = async (task: Task, scope?: SeriesScope) => {
    if (task.seriesId && !scope) { setTaskEditor(null); setSeriesDelete({ task }); return; }
    if (!scope && !window.confirm(`“${task.title}” 할 일을 삭제할까요?`)) return;
    const previous = tasks;
    const gone = (item: Task) => item.id === task.id || (scope === "later" && item.seriesId === task.seriesId && item.dueDate >= task.dueDate);
    setTasks((current) => current.filter((item) => !gone(item)));
    setTaskEditor(null);
    const session = await getSession();
    const error = "error" in session ? session.error : scope === "later" ? await deleteTaskSeries(session.supabase, session.userId, task) : await deleteTask(session.supabase, session.userId, task.id);
    if (error) { setTasks(previous); notify(error, "error"); return; }
    refreshCalendar();
    notify("할 일을 삭제했어요.");
  };

  const toggleTask = async (task: Task) => {
    const status = task.status === "done" ? "todo" : "done";
    const apply = (next: Task) => {
      setChecks((current) => ({ ...current, [next.id]: next.status }));
      putTask(next);
    };
    apply({ ...task, status });
    const session = await getSession();
    const error = "error" in session ? session.error : await setTaskStatus(session.supabase, session.userId, task.id, status);
    if (error) {
      apply(task);
      notify(error, "error");
      return;
    }
    refreshCalendar();
  };

  const saveEvent = async (input: EventInput, { repeat, scope }: SaveOptions) => {
    const editing = eventEditor?.event ?? null;
    const session = await getSession();
    if ("error" in session) return session.error;
    const { supabase, userId } = session;
    const error = repeat.rule !== "none" && !editing?.seriesId ? (await writeRepeatingEvent(supabase, userId, input, repeat, editing?.id)).error
      : editing?.seriesId && scope === "later" ? await updateEventSeries(supabase, userId, editing, input)
        : await writeEvent(supabase, userId, input, editing?.id);
    if (error) return error;
    setEventEditor(null);
    refreshCalendar();
    notify(editing ? "일정을 수정했어요." : "일정을 추가했어요.");
    return null;
  };

  const removeEvent = async (event: CalendarEvent, scope?: SeriesScope) => {
    if (event.seriesId && !scope) { setEventEditor(null); setSeriesDelete({ event }); return; }
    if (!scope && !window.confirm(`“${event.title}” 일정을 삭제할까요?`)) return;
    const session = await getSession();
    if ("error" in session) { notify(session.error, "error"); return; }
    if (scope === "later") {
      const error = await deleteEventSeries(session.supabase, session.userId, event);
      if (error) { notify(error, "error"); return; }
    } else {
      const { error } = await session.supabase.from("events").delete().eq("id", event.id).eq("user_id", session.userId);
      if (error) {
        console.error("Failed to delete event", error);
        notify("일정을 삭제하지 못했습니다.", "error");
        return;
      }
    }
    setEventEditor(null);
    refreshCalendar();
    notify("일정을 삭제했어요.");
  };

  /** Takes back what one input did: removes the rows it saved and puts back the events it deleted. */
  const undoInput = async (rows: SavedRow[], deleted: CalendarEvent[]) => {
    setToast(null);
    const session = await getSession();
    if ("error" in session) { notify(session.error, "error"); return; }
    let failed = false;
    for (const { table, ids } of rows) {
      const { error } = await session.supabase.from(table).delete().in("id", ids).eq("user_id", session.userId);
      if (error) { console.error("Failed to undo", table, error); failed = true; continue; }
      if (table === "tasks") setTasks((current) => current.filter((task) => !ids.includes(task.id)));
    }
    for (const event of deleted) {
      const error = await writeEvent(session.supabase, session.userId, {
        title: event.title, description: event.description ?? "", date: event.date, endDate: event.endDate ?? "", startTime: event.startTime, endTime: event.endTime, category: event.category,
      }, undefined, event.id);
      if (error) failed = true;
    }
    refreshCalendar();
    notify(failed ? "일부 항목을 되돌리지 못했습니다." : !deleted.length ? "등록을 되돌렸어요." : !rows.length ? "삭제한 일정을 되돌렸어요." : "등록과 삭제를 되돌렸어요.", failed ? "error" : "success");
  };

  /** Deletes calendar events and offers undo. All go in one request, so either every one is deleted or none. */
  const deleteEvents = async (chosen: CalendarEvent[]): Promise<string | null> => {
    const session = await getSession();
    if ("error" in session) return session.error;
    const { error } = await session.supabase.from("events").delete().in("id", chosen.map((event) => event.id)).eq("user_id", session.userId);
    if (error) {
      console.error("Failed to delete events", error);
      return "일정을 삭제하지 못했습니다. 다시 시도해주세요.";
    }
    refreshCalendar();
    setToast({ message: deletedMessage(chosen), tone: "success", action: { label: "되돌리기", run: () => void undoInput([], chosen) } });
    return null;
  };

  /** Saves organized items and offers undo, together with events the same input deleted; returns the ones that failed, or null when all were saved. */
  const registerItems = async (items: OrganizedItem[], deleted: CalendarEvent[] = []) => {
    const session = await getSession();
    if ("error" in session) return { error: session.error, failed: items };
    const failed: OrganizedItem[] = [];
    const rows: SavedRow[] = [];
    let reason = "";
    for (const item of items) {
      const title = itemSaveTitle(item);
      const id = createUuid();
      let error: string | null;
      let ids = [id];
      const start = item.date ?? today;
      const repeat: Repeat | null = item.repeat && item.repeat !== "none" ? { rule: item.repeat, until: item.repeatUntil ?? defaultUntil(start, item.repeat) } : null;
      if (item.kind === "task") {
        const task: Task = { id, title, description: item.memo, status: "todo", priority: item.priority, category: item.category, dueDate: start, dueTime: item.startTime ?? undefined };
        const result = repeat ? await saveRepeatingTask(session.supabase, session.userId, task, repeat) : { ...await saveTask(session.supabase, session.userId, task, true), tasks: [task] };
        error = result.taskSaved ? null : result.error ?? "할 일을 저장하지 못했습니다.";
        ids = result.tasks.map((saved) => saved.id);
        if (!error) putTask(result.tasks[0]);
      } else if (item.kind === "event") {
        const input: EventInput = { title, description: item.memo, date: start, endDate: item.endDate ?? "", startTime: item.startTime ?? "", endTime: item.endTime ?? "", category: item.category };
        if (repeat) ({ ids, error } = await writeRepeatingEvent(session.supabase, session.userId, input, repeat, id));
        else error = await writeEvent(session.supabase, session.userId, input, undefined, id);
      } else {
        const { error: noteError } = await session.supabase.from("notes").insert({ id, user_id: session.userId, title, content: item.memo, category: item.category || "메모" });
        if (noteError) console.error("Failed to save organized note", noteError);
        error = noteError ? "메모를 저장하지 못했습니다." : null;
      }
      if (error) { failed.push(item); reason ||= error; }
      else rows.push({ table: item.kind === "task" ? "tasks" : item.kind === "event" ? "events" : "notes", ids });
    }
    if (rows.length) refreshCalendar();
    if (failed.length) return { error: `${rows.length ? `${rows.length}개는 등록했고, ` : ""}${failed.length}개는 등록하지 못했어요. ${reason}`, failed };
    setToast({ message: [savedMessage(items), ...(deleted.length ? [deletedMessage(deleted)] : [])].join(" / "), tone: "success", action: { label: "되돌리기", run: () => void undoInput(rows, deleted) } });
    return null;
  };

  /** Plain, short input is registered right away; long, inferred or incomplete results are reviewed first. */
  const handleOrganized = async (result: OrganizeResponse) => {
    // One event fits the delete request: delete it right away. Several: show them and let the person pick.
    const matches = result.removal?.events ?? [];
    const deleted = matches.length === 1 ? matches : [];
    if (deleted.length) {
      const error = await deleteEvents(deleted);
      if (error) { notify(error, "error"); return false; }
    } else if (matches.length) setDeleteChoices(matches);
    if (!result.items.length) return deleted.length > 0;
    const clear = result.source === "ai" && result.items.length <= DIRECT_LIMIT
      && result.items.every((item) => !item.suggested && (item.kind !== "event" || item.date));
    if (!clear) { setReview(result); return false; }
    const problem = await registerItems(result.items, deleted);
    if (!problem) return true;
    setReview({ items: problem.failed, source: result.source, notice: problem.error });
    return false;
  };

  const registerReviewed = async (items: OrganizedItem[]) => {
    const problem = await registerItems(items);
    if (problem) return problem;
    setReview(null);
    setInputKey((key) => key + 1);
    return null;
  };

  const deleteChosen = async (chosen: CalendarEvent[]) => {
    const error = await deleteEvents(chosen);
    if (error) return error;
    setDeleteChoices(null);
    setInputKey((key) => key + 1);
    return null;
  };

  const categoriesSaved = (renames: CategoryRenames) => {
    setTasks((current) => current.map((task) => renames[task.category] ? { ...task, category: renames[task.category] } : task));
    if (Object.keys(renames).length) refreshCalendar();
    notify("카테고리를 저장했어요.");
  };

  const openEvent = (event: CalendarEvent) => setEventEditor({ event, defaultDate: event.date });
  const taskActions = { onToggle: toggleTask, onOpen: (task: Task) => setTaskEditor({ task, defaultDate: task.dueDate }), onDelete: (task: Task) => void removeTask(task) };
  const editingTask = taskEditor?.task ?? null;
  const editingEvent = eventEditor?.event ?? null;

  const home = page === "home";

  return <>
    {!home && <div className="planner-tools"><CalendarSearch version={calendarVersion} onOpenEvent={openEvent} onOpenTask={taskActions.onOpen} /><button type="button" className="button" onClick={() => setImporting(true)}>Google 캘린더 가져오기</button></div>}
    <div className={`dashboard-row dashboard-row-planning${home ? "" : " planner-row"}`}>
      {home && <SmartInput key={inputKey} timeZone={timeZone} firstTime={firstTime} onOrganized={handleOrganized} />}
      <DayPanel
        key={day.date}
        date={day.date}
        today={today}
        events={dayEvents}
        tasks={dayTasks}
        upcoming={upcoming}
        loading={day.loading}
        failed={day.failed}
        {...taskActions}
        onQuickAdd={quickAddTask}
        onAddEvent={() => setEventEditor({ event: null, defaultDate: day.date })}
        onOpenEvent={openEvent}
      />
      <WeeklyCalendar
        page={page}
        events={events}
        tasks={calendarTasks}
        timeZone={timeZone}
        version={calendarVersion}
        onSelect={setDay}
        onAddEvent={(date) => setEventEditor({ event: null, defaultDate: date })}
        onOpenEvent={openEvent}
        onOpenTask={taskActions.onOpen}
      />
    </div>
    {home && <div className="dashboard-row dashboard-row-focus">
      <OpenTasks
        tasks={tasks}
        today={today}
        more={moreTasks}
        {...taskActions}
        onCreate={() => setTaskEditor({ task: null, defaultDate: today })}
        onEditCategories={() => setEditingCategories(true)}
      />
      {children}
    </div>}
    {importing && <CalendarImportDialog timeZone={timeZone} onClose={() => setImporting(false)} onImported={(message) => { setImporting(false); refreshCalendar(); notify(message); }} />}
    {taskEditor && <TaskDialog
      key={editingTask?.id ?? `new-${taskEditor.defaultDate}`}
      task={editingTask}
      defaultDate={taskEditor.defaultDate}
      onClose={() => setTaskEditor(null)}
      onSave={saveTaskDraft}
      onDelete={editingTask ? () => removeTask(editingTask) : undefined}
    />}
    {eventEditor && <EventDialog
      key={editingEvent?.id ?? `new-${eventEditor.defaultDate}`}
      event={editingEvent}
      defaultDate={eventEditor.defaultDate}
      onClose={() => setEventEditor(null)}
      onSave={saveEvent}
      onDelete={editingEvent ? () => removeEvent(editingEvent) : undefined}
    />}
    {editingCategories && <CategoryEditor onClose={() => setEditingCategories(false)} onSaved={categoriesSaved} />}
    {review && <OrganizeDialog result={review} onClose={() => setReview(null)} onRegister={registerReviewed} />}
    {deleteChoices && !review && <DeleteEventsDialog events={deleteChoices} onClose={() => setDeleteChoices(null)} onDelete={deleteChosen} />}
    {seriesDelete && <SeriesDeleteDialog
      title={"event" in seriesDelete ? seriesDelete.event.title : seriesDelete.task.title}
      onClose={() => setSeriesDelete(null)}
      onDelete={async (scope) => { await ("event" in seriesDelete ? removeEvent(seriesDelete.event, scope) : removeTask(seriesDelete.task, scope)); setSeriesDelete(null); }}
    />}
    {toast && <Toast message={toast.message} tone={toast.tone} action={toast.action} onDone={() => setToast(null)} />}
  </>;
}
