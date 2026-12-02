import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyStringToNull } from "./date";
import type { Priority, Task, TaskStatus } from "./types";

export const PRIORITY_LABEL: Record<Priority, string> = { high: "높음", medium: "보통", low: "낮음" };
export const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

export interface TaskSaveResult {
  /** The task row itself was written. */
  taskSaved: boolean;
  /** User-facing message when something failed (task or calendar sync). */
  error: string | null;
}

/**
 * Writes a task and keeps its linked calendar event (events.source_task_id) in sync,
 * the same contract TaskManager and QuickAddModal follow.
 */
export async function saveTask(supabase: SupabaseClient, userId: string, task: Task, isNew: boolean): Promise<TaskSaveResult> {
  const editable = {
    title: task.title,
    description: task.description ?? "",
    status: task.status,
    priority: task.priority,
    category: task.category,
    project_id: emptyStringToNull(task.projectId),
    due_date: task.dueDate,
    due_time: emptyStringToNull(task.dueTime),
  };
  const result = isNew
    ? await supabase.from("tasks").upsert({ id: task.id, user_id: userId, ...editable }, { onConflict: "id" })
    : await supabase.from("tasks").update(editable).eq("id", task.id).eq("user_id", userId);
  if (result.error) {
    console.error("Failed to save task", result.error);
    return { taskSaved: false, error: "할 일을 저장하지 못했습니다." };
  }
  const { error: eventError } = await supabase.from("events").upsert({
    user_id: userId,
    source_task_id: task.id,
    title: task.title,
    description: task.description ?? "",
    event_date: task.dueDate,
    start_time: emptyStringToNull(task.dueTime),
    end_time: null,
    category: task.category,
  }, { onConflict: "source_task_id" });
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
