"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { Toast, type ToastTone } from "@/components/common/Toast";
import { getLocalDateString } from "@/lib/date";
import { writeEvent, type EventInput } from "@/lib/events";
import { createClient } from "@/lib/supabase/client";
import { deleteTask, saveTask, setTaskStatus } from "@/lib/tasks";
import type { CalendarEvent, Task } from "@/lib/types";
import { createUuid } from "@/lib/uuid";
import { EventDialog } from "./EventDialog";
import { OrganizeDialog, type DraftItem } from "./OrganizeDialog";
import { itemSaveTitle } from "@/lib/organize";
import { TaskDialog, type TaskDraft } from "./TaskDialog";
import { TodayTasks } from "./TodayTasks";
import { WeeklyCalendar } from "./WeeklyCalendar";

type Session = { supabase: SupabaseClient; userId: string } | { error: string };
type TaskEditor = { task: Task | null; defaultDate: string };
type EventEditor = { event: CalendarEvent | null; defaultDate: string };

async function getSession(): Promise<Session> {
  const supabase = createClient();
  if (!supabase) return { error: "데이터베이스 연결 설정을 확인해주세요." };
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { error: "로그인 정보를 확인하지 못했습니다." };
  return { supabase, userId: user.id };
}

interface DashboardPlanningProps {
  initialTasks: Task[];
  events: CalendarEvent[];
  calendarTasks: Task[];
  timeZone: string;
}

/** Owns the dashboard's task list and calendar so both stay in sync without leaving the page. */
export function DashboardPlanning({ initialTasks, events, calendarTasks, timeZone }: DashboardPlanningProps) {
  const today = getLocalDateString(timeZone);
  const [tasks, setTasks] = useState(initialTasks);
  const [taskEditor, setTaskEditor] = useState<TaskEditor | null>(null);
  const [eventEditor, setEventEditor] = useState<EventEditor | null>(null);
  const [organizeOpen, setOrganizeOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: ToastTone } | null>(null);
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
    const task: Task = { id: createUuid(), title, description: "", status: "todo", priority: "medium", category: "개인", dueDate: today };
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

  const saveTaskDraft = async (draft: TaskDraft) => {
    const editing = taskEditor?.task ?? null;
    const task: Task = { ...(editing ?? { id: createUuid(), status: "todo" as const }), ...draft, dueTime: draft.dueTime || undefined };
    const session = await getSession();
    if ("error" in session) return session.error;
    const result = await saveTask(session.supabase, session.userId, task, !editing);
    if (!result.taskSaved) return result.error;
    putTask(task);
    refreshCalendar();
    setTaskEditor(null);
    notify(result.error ?? (editing ? "할 일을 수정했어요." : "할 일을 추가했어요."), result.error ? "error" : "success");
    return null;
  };

  const removeTask = async (task: Task) => {
    if (!window.confirm(`“${task.title}” 할 일을 삭제할까요?`)) return;
    const previous = tasks;
    setTasks((current) => current.filter((item) => item.id !== task.id));
    setTaskEditor(null);
    const session = await getSession();
    const error = "error" in session ? session.error : await deleteTask(session.supabase, session.userId, task.id);
    if (error) { setTasks(previous); notify(error, "error"); return; }
    refreshCalendar();
    notify("할 일을 삭제했어요.");
  };

  const toggleTask = async (task: Task) => {
    const status = task.status === "done" ? "todo" : "done";
    setTasks((current) => current.map((item) => item.id === task.id ? { ...item, status } : item));
    const session = await getSession();
    const error = "error" in session ? session.error : await setTaskStatus(session.supabase, session.userId, task.id, status);
    if (error) {
      setTasks((current) => current.map((item) => item.id === task.id ? task : item));
      notify(error, "error");
      return;
    }
    refreshCalendar();
  };

  const saveEvent = async (input: EventInput) => {
    const editing = eventEditor?.event ?? null;
    const session = await getSession();
    if ("error" in session) return session.error;
    const error = await writeEvent(session.supabase, session.userId, input, editing?.id);
    if (error) return error;
    setEventEditor(null);
    refreshCalendar();
    notify(editing ? "일정을 수정했어요." : "일정을 추가했어요.");
    return null;
  };

  const removeEvent = async (event: CalendarEvent) => {
    if (!window.confirm(`“${event.title}” 일정을 삭제할까요?`)) return;
    const session = await getSession();
    if ("error" in session) { notify(session.error, "error"); return; }
    const { error } = await session.supabase.from("events").delete().eq("id", event.id).eq("user_id", session.userId);
    if (error) {
      console.error("Failed to delete event", error);
      notify("일정을 삭제하지 못했습니다.", "error");
      return;
    }
    setEventEditor(null);
    refreshCalendar();
    notify("일정을 삭제했어요.");
  };

  /** Saves the items chosen in the paste organizer; keeps the dialog open with an error if any fail. */
  const registerItems = async (items: DraftItem[]) => {
    const session = await getSession();
    if ("error" in session) return session.error;
    const failed: string[] = [];
    let saved = 0;
    for (const item of items) {
      const title = itemSaveTitle(item);
      if (item.kind === "task") {
        const task: Task = { id: createUuid(), title, description: item.memo, status: "todo", priority: item.priority, category: item.category, dueDate: item.date ?? today, dueTime: item.startTime ?? undefined };
        const result = await saveTask(session.supabase, session.userId, task, true);
        if (result.taskSaved) { putTask(task); saved += 1; } else failed.push(item.title);
      } else if (item.kind === "event") {
        const error = await writeEvent(session.supabase, session.userId, {
          title, description: item.memo, date: item.date ?? today, endDate: item.endDate ?? "", startTime: item.startTime ?? "", endTime: item.endTime ?? "", category: item.category,
        });
        if (error) failed.push(item.title); else saved += 1;
      } else {
        const { error } = await session.supabase.from("notes").insert({ user_id: session.userId, title, content: item.memo, category: item.category || "메모" });
        if (error) { console.error("Failed to save organized note", error); failed.push(item.title); } else saved += 1;
      }
    }
    if (saved) refreshCalendar();
    if (failed.length) return `${saved}개 등록, ${failed.length}개 실패: ${failed.join(", ")}. 실패한 항목만 남기고 다시 등록해주세요.`;
    setOrganizeOpen(false);
    notify(`${saved}개를 등록했어요.`);
    return null;
  };

  const editingTask = taskEditor?.task ?? null;
  const editingEvent = eventEditor?.event ?? null;

  return <>
    <TodayTasks
      tasks={tasks}
      onToggle={toggleTask}
      onQuickAdd={quickAddTask}
      onOpen={(task) => setTaskEditor({ task, defaultDate: today })}
      onDelete={removeTask}
      onCreate={() => setTaskEditor({ task: null, defaultDate: today })}
      onOrganize={() => setOrganizeOpen(true)}
    />
    <WeeklyCalendar
      events={events}
      tasks={calendarTasks}
      timeZone={timeZone}
      version={calendarVersion}
      onAddEvent={(date) => setEventEditor({ event: null, defaultDate: date })}
      onOpenEvent={(event) => setEventEditor({ event, defaultDate: event.date })}
      onOpenTask={(task) => setTaskEditor({ task, defaultDate: task.dueDate })}
    />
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
    {organizeOpen && <OrganizeDialog timeZone={timeZone} onClose={() => setOrganizeOpen(false)} onRegister={registerItems} />}
    {toast && <Toast message={toast.message} tone={toast.tone} onDone={() => setToast(null)} />}
  </>;
}
