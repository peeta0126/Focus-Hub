import type { SupabaseClient } from "@supabase/supabase-js";
import { getLocalDateString } from "./date";
import type { Goal, Priority, Task, TaskStatus } from "./types";

export type Step = Task & { goalId: string };

interface GoalRow { id: string; title: string; description: string; target_date: string | null; status: string }

export function mapGoal(row: GoalRow): Goal {
  return { id: row.id, title: row.title, description: row.description, targetDate: row.target_date ?? "", status: row.status as Goal["status"] };
}

/** Loads every goal's steps, in the order they are due. `missing` is set while the database has no goal_id column yet. */
export async function fetchSteps(supabase: SupabaseClient, userId: string): Promise<{ steps: Step[]; error: unknown; missing: boolean }> {
  const { data, error } = await supabase.from("tasks").select("*").eq("user_id", userId).not("goal_id", "is", null).order("due_date").order("created_at");
  if (error) return { steps: [], error, missing: error.code === "42703" || error.code === "PGRST204" };
  return {
    steps: data.map((row) => ({ id: row.id, title: row.title, description: row.description, status: row.status as TaskStatus, priority: row.priority as Priority, category: row.category, dueDate: row.due_date ?? "", dueTime: row.due_time ?? undefined, goalId: row.goal_id })),
    error: null,
    missing: false,
  };
}

/** Goals with the nearest date first; goals without one come last. */
export function byTargetDate(a: Goal, b: Goal) {
  return (a.targetDate || "9999").localeCompare(b.targetDate || "9999");
}

/** "90일 남음", "오늘까지" or "3일 지남". */
export function daysLeftLabel(targetDate: string, today = getLocalDateString()): string {
  if (!targetDate) return "날짜 없음";
  const days = Math.round((Date.parse(targetDate) - Date.parse(today)) / 86_400_000);
  return days > 0 ? `${days}일 남음` : days === 0 ? "오늘까지" : `${-days}일 지남`;
}
