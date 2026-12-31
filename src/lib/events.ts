import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyStringToNull } from "./date";
import type { CalendarEvent } from "./types";
import { createUuid } from "./uuid";

const EVENT_COLUMNS = "id,title,description,event_date,end_date,start_time,end_time,category,source_task_id";
/** Columns that exist before the 202612020001 migration adds end_date. */
const LEGACY_EVENT_COLUMNS = "id,title,description,event_date,start_time,end_time,category,source_task_id";

export const DEFAULT_EVENT_CATEGORY = "일정";
export const MISSING_END_DATE_MESSAGE = "여러 날 일정을 쓰려면 Supabase에 end_date 마이그레이션을 먼저 적용해주세요.";

interface EventRow {
  id: string;
  title: string;
  description?: string | null;
  event_date: string;
  end_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  category: string;
  source_task_id?: string | null;
}

export interface EventInput {
  title: string;
  description: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  category: string;
}

export function mapEventRow(row: EventRow): CalendarEvent {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? "",
    date: row.event_date,
    endDate: row.end_date && row.end_date > row.event_date ? row.end_date : undefined,
    startTime: row.start_time ?? "",
    endTime: row.end_time ?? "",
    category: row.category,
    sourceTaskId: row.source_task_id ?? undefined,
  };
}

export function eventLastDate(event: Pick<CalendarEvent, "date" | "endDate">): string {
  return event.endDate && event.endDate > event.date ? event.endDate : event.date;
}

export function eventCoversDate(event: Pick<CalendarEvent, "date" | "endDate">, date: string): boolean {
  return event.date <= date && date <= eventLastDate(event);
}

function shortDate(date: string) {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
}

/** When an event takes place; `withDate` names the day too, for lists that span several days. */
export function eventTime(event: CalendarEvent, withDate = false): string {
  const start = event.startTime.slice(0, 5);
  const end = event.endTime.slice(0, 5);
  if (event.endDate) return `${shortDate(event.date)}${start ? ` ${start}` : ""} – ${shortDate(eventLastDate(event))}${end ? ` ${end}` : ""}`;
  if (withDate) return `${shortDate(event.date)}${start ? ` ${start}` : ""}`;
  if (start && end) return `${start} – ${end}`;
  if (start) return start;
  return end ? `종료 ${end}` : "시간 미정";
}

export interface EventSpan {
  event: CalendarEvent;
  /** First and last column in the row, both inclusive. */
  start: number;
  end: number;
  /** Vertical slot, so overlapping events never share a line. */
  lane: number;
  /** The event began before, or goes on after, this row. */
  continuesBefore: boolean;
  continuesAfter: boolean;
}

/** Lays out multi-day events as one bar each over a row of consecutive dates (a calendar week). */
export function layoutSpans(events: CalendarEvent[], dates: string[]): EventSpan[] {
  const first = dates[0];
  const last = dates[dates.length - 1];
  const laneEnds: number[] = [];
  return events
    .filter((event) => event.endDate && event.date <= last && eventLastDate(event) >= first)
    .sort((a, b) => a.date.localeCompare(b.date) || eventLastDate(b).localeCompare(eventLastDate(a)))
    .map((event) => {
      const continuesBefore = event.date < first;
      const continuesAfter = eventLastDate(event) > last;
      const start = continuesBefore ? 0 : dates.indexOf(event.date);
      const end = continuesAfter ? dates.length - 1 : dates.indexOf(eventLastDate(event));
      const free = laneEnds.findIndex((laneEnd) => laneEnd < start);
      const lane = free === -1 ? laneEnds.length : free;
      laneEnds[lane] = end;
      return { event, start, end, lane, continuesBefore, continuesAfter };
    });
}

/** True when the database predates the end_date column (PostgREST/Postgres "undefined column"). */
export function isMissingEndDateError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === "42703" || error.code === "PGRST204" || /end_date/.test(error.message ?? "");
}

/** Events overlapping [start, end], including multi-day events that began earlier. */
export async function fetchEventsOverlapping(supabase: SupabaseClient, userId: string, start: string, end: string) {
  const run = (withEndDate: boolean) => {
    const base = supabase.from("events").select(withEndDate ? EVENT_COLUMNS : LEGACY_EVENT_COLUMNS).eq("user_id", userId).lte("event_date", end);
    const ranged = withEndDate ? base.or(`end_date.gte.${start},event_date.gte.${start}`) : base.gte("event_date", start);
    return ranged.order("event_date").order("start_time");
  };
  let result = await run(true);
  if (result.error && isMissingEndDateError(result.error)) result = await run(false);
  if (result.error) return { events: [] as CalendarEvent[], error: result.error };
  const rows = (result.data ?? []) as unknown as EventRow[];
  const events = rows.map(mapEventRow).filter((event) => event.date <= end && eventLastDate(event) >= start);
  return { events, error: null };
}

/**
 * Inserts a new event, or updates `eventId`. On a database without the end_date column,
 * single-day events still save. Returns a user-facing error, or null on success.
 */
export async function writeEvent(supabase: SupabaseClient, userId: string, input: EventInput, eventId?: string, newId = createUuid()): Promise<string | null> {
  const row = toEventRow(input, userId);
  const write = (values: Partial<typeof row>) => eventId
    ? supabase.from("events").update(values).eq("id", eventId).eq("user_id", userId)
    : supabase.from("events").insert({ id: newId, ...values });
  let { error } = await write(row);
  if (error && isMissingEndDateError(error)) {
    if (row.end_date) return MISSING_END_DATE_MESSAGE;
    const { end_date: _unused, ...withoutEndDate } = row;
    void _unused;
    ({ error } = await write(withoutEndDate));
  }
  if (!error) return null;
  console.error("Failed to save event", error);
  return "일정을 저장하지 못했습니다. 다시 시도해주세요.";
}

export function toEventRow(input: EventInput, userId: string) {
  return {
    user_id: userId,
    title: input.title.trim(),
    description: input.description.trim(),
    event_date: input.date,
    end_date: input.endDate && input.endDate > input.date ? input.endDate : null,
    start_time: emptyStringToNull(input.startTime),
    end_time: emptyStringToNull(input.endTime),
    category: input.category.trim() || DEFAULT_EVENT_CATEGORY,
  };
}
