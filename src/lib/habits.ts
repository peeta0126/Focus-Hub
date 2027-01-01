import type { SupabaseClient } from "@supabase/supabase-js";
import { getDateRangeStrings, getMonthRange } from "./calendar";
import { addDaysToDateString, DEFAULT_TIME_ZONE, getDateStringInTimeZone, getLocalDateString } from "./date";

export interface TrackedHabit {
  id: string;
  title: string;
  icon: string;
  frequency: "daily" | "weekly";
  targetCount: number;
  active: boolean;
  createdDate: string;
  /** The day it was deleted. It counts up to the day before. */
  endedDate?: string;
}

/** Whether a habit belonged to the list on a day: from the day it was made until the day before it was deleted. */
export function wasActiveOn(habit: TrackedHabit, date: string) {
  return habit.createdDate <= date && (!habit.endedDate || date < habit.endedDate);
}

/**
 * Deletes a habit from today on. Its row stays, inactive and not changed again, so that `updated_at` is the day it ended
 * and the days before keep their records. One made today with nothing recorded earlier leaves nothing to keep and is removed.
 */
export async function endHabit(supabase: SupabaseClient, userId: string, habitId: string): Promise<{ error: unknown }> {
  const [settings, habit, records] = await Promise.all([
    supabase.from("settings").select("timezone").eq("user_id", userId).maybeSingle(),
    supabase.from("habits").select("created_at").eq("id", habitId).eq("user_id", userId).single(),
    supabase.from("habit_records").select("date,completed").eq("habit_id", habitId).eq("user_id", userId),
  ]);
  const error = settings.error ?? habit.error ?? records.error;
  if (error || !habit.data) return { error: error ?? new Error("Habit not found") };
  const timeZone = settings.data?.timezone || DEFAULT_TIME_ZONE;
  const today = getLocalDateString(timeZone);
  const hasPast = getDateStringInTimeZone(new Date(habit.data.created_at), timeZone) < today || (records.data ?? []).some((record) => record.completed && record.date < today);
  return hasPast
    ? supabase.from("habits").update({ active: false }).eq("id", habitId).eq("user_id", userId)
    : supabase.from("habits").delete().eq("id", habitId).eq("user_id", userId);
}

export interface HabitCompletion {
  habitId: string;
  date: string;
  completed: boolean;
}

export interface HabitStatistics {
  completedDays: number;
  achievementRate: number | null;
  currentStreak: number | null;
  longestStreak: number | null;
  targetDays: number;
}

function mondayKey(dateString: string) {
  const date = new Date(`${dateString}T12:00:00Z`);
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return date.toISOString().slice(0, 10);
}

function getEligibleDates(habit: TrackedHabit, monthDate: string, today: string) {
  const range = getMonthRange(monthDate);
  const lastDay = habit.endedDate ? addDaysToDateString(habit.endedDate, -1) : today;
  const end = [range.end, today, lastDay].sort()[0];
  if (end < range.start || end < habit.createdDate) return [];
  const start = habit.createdDate > range.start ? habit.createdDate : range.start;
  return getDateRangeStrings({ start, end });
}

function getCompletedDates(records: HabitCompletion[], habitId: string, start: string, end: string) {
  return new Set(records.filter((record) => record.habitId === habitId && record.completed && record.date >= start && record.date <= end).map((record) => record.date));
}

function getDailyStreaks(eligibleDates: string[], completedDates: Set<string>, today: string) {
  let longest = 0;
  let running = 0;
  for (const date of eligibleDates) {
    if (completedDates.has(date)) {
      running += 1;
      longest = Math.max(longest, running);
    } else {
      running = 0;
    }
  }

  let current = 0;
  let index = eligibleDates.length - 1;
  if (eligibleDates[index] === today && !completedDates.has(today)) index -= 1;
  for (; index >= 0; index -= 1) {
    if (!completedDates.has(eligibleDates[index])) break;
    current += 1;
  }
  return { current, longest };
}

export function calculateHabitStatistics(habit: TrackedHabit, records: HabitCompletion[], monthDate: string, today: string): HabitStatistics {
  const range = getMonthRange(monthDate);
  const eligibleDates = getEligibleDates(habit, monthDate, today);
  const completedDates = getCompletedDates(records, habit.id, range.start, range.end);
  const eligibleDateSet = new Set(eligibleDates);
  const eligibleCompletions = new Set([...completedDates].filter((date) => eligibleDateSet.has(date)));

  if (habit.frequency === "weekly") {
    const weekCount = new Set(eligibleDates.map(mondayKey)).size;
    const targetDays = weekCount * Math.max(0, habit.targetCount);
    return {
      completedDays: completedDates.size,
      achievementRate: targetDays === 0 ? null : Math.min(100, Math.round((eligibleCompletions.size / targetDays) * 100)),
      currentStreak: null,
      longestStreak: null,
      targetDays,
    };
  }

  const targetDays = eligibleDates.length;
  const streaks = getDailyStreaks(eligibleDates, eligibleCompletions, today);
  return {
    completedDays: completedDates.size,
    achievementRate: targetDays === 0 ? null : Math.min(100, Math.round((eligibleCompletions.size / targetDays) * 100)),
    currentStreak: habit.endedDate ? null : streaks.current,
    longestStreak: streaks.longest,
    targetDays,
  };
}

export function calculateAllHabitStatistics(habits: TrackedHabit[], records: HabitCompletion[], monthDate: string, today: string): HabitStatistics {
  const range = getMonthRange(monthDate);
  const completedDates = new Set(records.filter((record) => record.completed && record.date >= range.start && record.date <= range.end).map((record) => record.date));
  const perHabit = habits.map((habit) => calculateHabitStatistics(habit, records, monthDate, today));
  const targetDays = perHabit.reduce((sum, stats) => sum + stats.targetDays, 0);
  const completions = habits.reduce((sum, habit) => {
    const eligibleDates = new Set(getEligibleDates(habit, monthDate, today));
    const completedForHabit = getCompletedDates(records, habit.id, range.start, range.end);
    return sum + [...completedForHabit].filter((date) => eligibleDates.has(date)).length;
  }, 0);
  return {
    completedDays: completedDates.size,
    achievementRate: targetDays === 0 ? null : Math.min(100, Math.round((completions / targetDays) * 100)),
    currentStreak: null,
    longestStreak: null,
    targetDays,
  };
}
