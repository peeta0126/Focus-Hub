import { addDaysToDateString } from "./date";

export type RepeatRule = "none" | "daily" | "weekly" | "monthly";
export interface Repeat { rule: RepeatRule; /** Last day a repetition may start on. */ until: string }

export const REPEAT_OPTIONS: { value: RepeatRule; label: string }[] = [
  { value: "none", label: "안 함" },
  { value: "daily", label: "매일" },
  { value: "weekly", label: "매주" },
  { value: "monthly", label: "매달" },
];

/** Each repetition is a row of its own, so it can be moved, checked or deleted alone. */
export const REPEAT_LIMIT = 100;
export const MISSING_SERIES_MESSAGE = "반복 기능은 아직 준비 중이에요. 반복을 ‘안 함’으로 바꾸면 저장할 수 있어요.";

/** The same day `amount` months later, or null when that month has no such day (the 31st). */
function sameDayOfMonth(date: string, amount: number): string | null {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1 + amount, day));
  return next.getUTCDate() === day ? next.toISOString().slice(0, 10) : null;
}

/** First days of every repetition, starting with `start` itself. */
export function repeatDates(start: string, { rule, until }: Repeat): string[] {
  const dates = [start];
  if (rule === "none" || !until) return dates;
  for (let step = 1; dates.length < REPEAT_LIMIT && step <= REPEAT_LIMIT * 2; step += 1) {
    const next = rule === "monthly" ? sameDayOfMonth(start, step) : addDaysToDateString(start, step * (rule === "weekly" ? 7 : 1));
    if (!next) continue;
    if (next > until) break;
    dates.push(next);
  }
  return dates;
}

/** A sensible end when the person has not picked one: a month of days, about a term of weeks, a year of months. */
export function defaultUntil(start: string, rule: RepeatRule): string {
  return addDaysToDateString(start, rule === "daily" ? 30 : rule === "weekly" ? 112 : 365);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** True when the database has no series_id column yet. */
export function isMissingSeriesError(error: { message?: string } | null | undefined): boolean {
  return /series_id/.test(error?.message ?? "");
}
