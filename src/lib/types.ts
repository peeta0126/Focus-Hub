export type Priority = "low" | "medium" | "high";
export type TaskStatus = "todo" | "in_progress" | "done";

export interface Task {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: Priority;
  category: string;
  dueDate: string;
  dueTime?: string;
  /** The goal this task is a step of. */
  goalId?: string;
  /** Shared by the repetitions of one repeating task. */
  seriesId?: string;
}

export interface Goal {
  id: string;
  title: string;
  description: string;
  targetDate: string;
  status: "active" | "completed" | "paused";
}

export interface Habit {
  id: string;
  title: string;
  icon: string;
  frequency: "daily" | "weekly";
  targetCount: number;
  active: boolean;
  completedToday: boolean;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  tags: string[];
  category: string;
  updatedAt: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  /** Last day of a multi-day event (inclusive); absent for single-day events. */
  endDate?: string;
  description?: string;
  startTime: string;
  endTime: string;
  category: string;
  sourceTaskId?: string;
  /** Shared by the repetitions of one repeating event. */
  seriesId?: string;
}
