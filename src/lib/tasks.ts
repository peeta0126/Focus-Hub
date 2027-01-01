import type { SupabaseClient } from "@supabase/supabase-js";
import { addDaysToDateString, emptyStringToNull } from "./date";
import { daysBetween, isMissingSeriesError, MISSING_SERIES_MESSAGE, repeatDates, type Repeat } from "./repeat";
import type { Priority, Task, TaskStatus } from "./types";
import { createUuid } from "./uuid";

export const PRIORITY_LABEL: Record<Priority, string> = { high: "높음", medium: "보통", low: "낮음" };
export const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

export interface TaskRow {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  category: string;
  due_date: string | null;
  due_time: string | null;
  goal_id?: string | null;
  series_id?: string | null;
}

export function mapTaskRow(row: TaskRow): Task {
  return {
    id: row.id, title: row.title, description: row.description, status: row.status as TaskStatus, priority: row.priority as Priority, category: row.category,
    dueDate: row.due_date ?? "", dueTime: row.due_time ?? undefined, goalId: row.goal_id ?? undefined, seriesId: row.series_id ?? undefined,
  };
}

export interface TaskSaveResult {
  /** The task row itself was written. */
  taskSaved: boolean;
  /** User-facing message when something failed (task or calendar sync). */
  error: string | null;
}

/**
 * Writes a task and keeps its linked calendar event (events.source_task_id) in sync,
 * the same contract TaskManager follows.
 */
export async function saveTask(supabase: SupabaseClient, userId: string, task: Task, isNew: boolean): Promise<TaskSaveResult> {
  const editable = {
    title: task.title,
    description: task.description ?? "",
    status: task.status,
    priority: task.priority,
    category: task.category,
    due_date: task.dueDate,
    due_time: emptyStringToNull(task.dueTime),
  };
  const result = isNew
    ? await supabase.from("tasks").upsert({ id: task.id, user_id: userId, ...editable, ...(task.goalId ? { goal_id: task.goalId } : {}) }, { onConflict: "id" })
    : await supabase.from("tasks").update(editable).eq("id", task.id).eq("user_id", userId);
  if (result.error) {
    console.error("Failed to save task", result.error);
    return { taskSaved: false, error: "할 일을 저장하지 못했습니다." };
  }
  const { error: eventError } = await supabase.from("events").upsert(linkedEvent(task, userId), { onConflict: "source_task_id" });
  if (eventError) {
    console.error("Failed to sync task event", eventError);
    return { taskSaved: true, error: "할 일은 저장됐지만 캘린더 동기화에 실패했습니다. 다시 저장해주세요." };
  }
  return { taskSaved: true, error: null };
}

export async function deleteTask(supabase: SupabaseClient, userId: string, taskId: string): Promise<string | null> {
  const { error } = await supabase.from("tasks").delete().eq("id", taskId).eq("user_id", userId);
  if (!error) return null;
  console.error("Failed to delete task", error);
  return "할 일을 삭제하지 못했습니다.";
}

export async function setTaskStatus(supabase: SupabaseClient, userId: string, taskId: string, status: TaskStatus): Promise<string | null> {
  const { error } = await supabase.from("tasks").update({ status }).eq("id", taskId).eq("user_id", userId);
  if (!error) return null;
  console.error("Failed to update task status", error);
  return "완료 상태를 저장하지 못했습니다.";
}

/** The calendar entry of a task. */
function linkedEvent(task: Task, userId: string) {
  return {
    user_id: userId,
    source_task_id: task.id,
    title: task.title,
    description: task.description ?? "",
    event_date: task.dueDate,
    start_time: emptyStringToNull(task.dueTime),
    end_time: null,
    category: task.category,
  };
}

/** Writes several tasks in one request, then their calendar entries in another. Their status is left alone. */
async function writeTasks(supabase: SupabaseClient, userId: string, tasks: Task[], series: boolean): Promise<TaskSaveResult> {
  const { error } = await supabase.from("tasks").upsert(tasks.map((task) => ({
    id: task.id, user_id: userId, title: task.title, description: task.description ?? "", priority: task.priority, category: task.category,
    due_date: task.dueDate, due_time: emptyStringToNull(task.dueTime), ...(series ? { series_id: task.seriesId } : {}),
  })), { onConflict: "id" });
  if (error) {
    console.error("Failed to save repeating task", error);
    return { taskSaved: false, error: isMissingSeriesError(error) ? MISSING_SERIES_MESSAGE : "할 일을 저장하지 못했습니다." };
  }
  const { error: eventError } = await supabase.from("events").upsert(tasks.map((task) => linkedEvent(task, userId)), { onConflict: "source_task_id" });
  if (!eventError) return { taskSaved: true, error: null };
  console.error("Failed to sync repeating task events", eventError);
  return { taskSaved: true, error: "할 일은 저장됐지만 캘린더 동기화에 실패했습니다. 다시 저장해주세요." };
}

/** Writes a task and its repetitions; returns every task of the new series. */
export async function saveRepeatingTask(supabase: SupabaseClient, userId: string, task: Task, repeat: Repeat): Promise<TaskSaveResult & { tasks: Task[] }> {
  const seriesId = createUuid();
  const tasks = repeatDates(task.dueDate, repeat).map((date, index): Task => index
    ? { ...task, id: createUuid(), status: "todo", dueDate: date, seriesId, goalId: undefined }
    : { ...task, seriesId });
  return { ...await writeTasks(supabase, userId, tasks, true), tasks };
}

/** Applies an edit to this task and every later one of its series; returns them as saved. */
export async function updateTaskSeries(supabase: SupabaseClient, userId: string, before: Task, task: Task): Promise<TaskSaveResult & { tasks: Task[] }> {
  const moved = daysBetween(before.dueDate, task.dueDate);
  const { data, error } = await supabase.from("tasks").select("*").eq("user_id", userId).eq("series_id", before.seriesId).gte("due_date", before.dueDate);
  if (error) { console.error("Failed to load task series", error); return { taskSaved: false, error: "할 일을 저장하지 못했습니다.", tasks: [] }; }
  const tasks = (data as TaskRow[]).map((row): Task => {
    const current = mapTaskRow(row);
    return { ...current, title: task.title, description: task.description, priority: task.priority, category: task.category, dueTime: task.dueTime, dueDate: addDaysToDateString(current.dueDate, moved) };
  });
  return { ...await writeTasks(supabase, userId, tasks, false), tasks };
}

/** Deletes this task and every later one of its series. */
export async function deleteTaskSeries(supabase: SupabaseClient, userId: string, task: Task): Promise<string | null> {
  const { error } = await supabase.from("tasks").delete().eq("user_id", userId).eq("series_id", task.seriesId).gte("due_date", task.dueDate);
  if (!error) return null;
  console.error("Failed to delete task series", error);
  return "할 일을 삭제하지 못했습니다.";
}

/** Saves what the task dialog holds: one task, a new series, or this and the later repetitions. */
export async function saveTaskDraft(supabase: SupabaseClient, userId: string, before: Task | null, task: Task, { repeat, scope }: { repeat: Repeat; scope: "one" | "later" }): Promise<TaskSaveResult & { tasks: Task[] }> {
  if (repeat.rule !== "none" && !before?.seriesId) return saveRepeatingTask(supabase, userId, task, repeat);
  if (before?.seriesId && scope === "later") return updateTaskSeries(supabase, userId, before, task);
  return { ...await saveTask(supabase, userId, task, !before), tasks: [task] };
}

/**
 * For lists of unfinished tasks of any date: a repeating task is listed once, as the latest one that is due,
 * or the next one when none is due yet. Expects tasks in due order.
 */
export function collapseSeries(tasks: Task[], today: string): Task[] {
  const shown = new Map<string, Task>();
  for (const task of tasks) {
    if (!task.seriesId || task.status === "done") continue;
    if (!shown.has(task.seriesId) || task.dueDate <= today) shown.set(task.seriesId, task);
  }
  return tasks.filter((task) => !task.seriesId || task.status === "done" || shown.get(task.seriesId) === task);
}
