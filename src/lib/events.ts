import type { SupabaseClient } from "@supabase/supabase-js";
import { addDaysToDateString, emptyStringToNull } from "./date";
import { daysBetween, isMissingSeriesError, MISSING_SERIES_MESSAGE, repeatDates, type Repeat } from "./repeat";
import type { ImportedEvent } from "./ics";
import type { CalendarEvent } from "./types";
import { createUuid } from "./uuid";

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
  series_id?: string | null;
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
    seriesId: row.series_id ?? undefined,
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
    const base = supabase.from("events").select("*").eq("user_id", userId).lte("event_date", end);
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
  return SAVE_FAILED;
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

const SAVE_FAILED = "일정을 저장하지 못했습니다. 다시 시도해주세요.";

/** Writes an event and its repetitions in one request, so either all are saved or none. Returns the saved ids. */
export async function writeRepeatingEvent(supabase: SupabaseClient, userId: string, input: EventInput, repeat: Repeat, eventId: string = createUuid()): Promise<{ ids: string[]; error: string | null }> {
  const first = toEventRow(input, userId);
  const length = first.end_date ? daysBetween(first.event_date, first.end_date) : 0;
  const seriesId = createUuid();
  const rows = repeatDates(input.date, repeat).map((date, index) => ({
    ...first, id: index ? createUuid() : eventId, series_id: seriesId, event_date: date, end_date: length ? addDaysToDateString(date, length) : null,
  }));
  const { error } = await supabase.from("events").upsert(rows, { onConflict: "id" });
  if (!error) return { ids: rows.map((row) => row.id), error: null };
  console.error("Failed to save repeating event", error);
  return { ids: [], error: isMissingSeriesError(error) ? MISSING_SERIES_MESSAGE : SAVE_FAILED };
}

/** Applies an edit to this event and every later one of its series. Moving it moves the later ones by as many days. */
export async function updateEventSeries(supabase: SupabaseClient, userId: string, event: CalendarEvent, input: EventInput): Promise<string | null> {
  const moved = daysBetween(event.date, input.date);
  const row = toEventRow(input, userId);
  const length = row.end_date ? daysBetween(row.event_date, row.end_date) : 0;
  const { data, error } = await supabase.from("events").select("id,event_date").eq("user_id", userId).eq("series_id", event.seriesId).gte("event_date", event.date);
  if (error) { console.error("Failed to load event series", error); return SAVE_FAILED; }
  const rows = data.map((item) => {
    const date = addDaysToDateString(item.event_date, moved);
    return { ...row, id: item.id, event_date: date, end_date: length ? addDaysToDateString(date, length) : null };
  });
  const { error: saveError } = await supabase.from("events").upsert(rows, { onConflict: "id" });
  if (!saveError) return null;
  console.error("Failed to save event series", saveError);
  return SAVE_FAILED;
}

/** Deletes this event and every later one of its series. */
export async function deleteEventSeries(supabase: SupabaseClient, userId: string, event: CalendarEvent): Promise<string | null> {
  const { error } = await supabase.from("events").delete().eq("user_id", userId).eq("series_id", event.seriesId).gte("event_date", event.date);
  if (!error) return null;
  console.error("Failed to delete event series", error);
  return "일정을 삭제하지 못했습니다.";
}

const IMPORT_BATCH = 200;

/** Saves imported events. One imported before is updated and keeps the category the person gave it. */
export async function importEvents(supabase: SupabaseClient, userId: string, events: ImportedEvent[], category: string): Promise<string | null> {
  for (let start = 0; start < events.length; start += IMPORT_BATCH) {
    const batch = events.slice(start, start + IMPORT_BATCH);
    // Dates instead of ids in the address: two hundred ids would make it too long.
    const dates = batch.map((event) => event.date).sort();
    const { data, error } = await supabase.from("events").select("external_id,category").eq("user_id", userId).not("external_id", "is", null).gte("event_date", dates[0]).lte("event_date", dates[dates.length - 1]);
    const known = new Map((data ?? []).map((row) => [row.external_id, row.category]));
    const { error: saveError } = error ? { error } : await supabase.from("events").upsert(batch.map((event) => ({
      user_id: userId, external_id: event.externalId, title: event.title, description: event.description, event_date: event.date, end_date: event.endDate,
      start_time: event.startTime, end_time: event.endTime, category: known.get(event.externalId) ?? category,
    })), { onConflict: "user_id,external_id" });
    if (!saveError) continue;
    console.error("Failed to import events", saveError);
    if (/external_id/.test(saveError.message)) return "가져오기 기능은 아직 준비 중이에요.";
    return start ? `${start}개까지 가져오고 멈췄어요. 다시 가져오면 나머지가 들어가요.` : "일정을 가져오지 못했습니다. 다시 시도해주세요.";
  }
  return null;
}
