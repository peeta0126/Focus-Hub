import ICAL from "ical.js";
import { addDaysToDateString } from "./date";

/** One calendar entry read from an .ics file; a repeating event gives one per repetition. */
export interface ImportedEvent {
  /** Stays the same between imports, so importing again updates instead of adding twice. */
  externalId: string;
  title: string;
  description: string;
  date: string;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
}

/** Most entries taken from one import. */
export const IMPORT_LIMIT = 2000;
/** Repetitions looked at per event before giving up, e.g. a daily event that began decades ago. */
const MAX_STEPS = 20_000;

function dateOf(time: ICAL.Time) {
  return `${time.year}-${String(time.month).padStart(2, "0")}-${String(time.day).padStart(2, "0")}`;
}

/** Google writes some descriptions as HTML. */
function plainText(value: string) {
  return value.replace(/<br\s*\/?>|<\/p>|<\/li>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n").trim();
}

/** Reads events that touch the days from `from` to `to`, with times shown in `timeZone`. Throws when the text is not a calendar. */
export function readCalendar(text: string, from: string, to: string, timeZone: string): ImportedEvent[] {
  const calendar = new ICAL.Component(ICAL.parse(text));
  if (calendar.name !== "vcalendar") throw new Error("Not a calendar file");
  for (const zone of calendar.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(zone);

  const clock = new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const local = (time: ICAL.Time) => time.isDate ? { date: dateOf(time), time: null } : { date: clock.format(time.toJSDate()).slice(0, 10), time: clock.format(time.toJSDate()).slice(11, 16) };

  const result: ImportedEvent[] = [];
  const add = (event: ICAL.Event, startTime: ICAL.Time, endTime: ICAL.Time, externalId: string) => {
    if (String(event.component.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED") return;
    const start = local(startTime);
    const end = local(endTime);
    // An all-day event ends on the morning after its last day, and "until midnight" belongs to the day before.
    if (startTime.isDate || (end.time === "00:00" && end.date > start.date)) {
      end.date = addDaysToDateString(end.date, -1);
      if (end.time) end.time = "23:59";
    }
    if (end.date < start.date) end.date = start.date;
    if (end.date < from || start.date > to || result.length >= IMPORT_LIMIT) return;
    result.push({
      externalId,
      title: (event.summary || "제목 없는 일정").trim().slice(0, 100),
      description: [event.location ? `장소: ${event.location}` : "", plainText(event.description ?? "")].filter(Boolean).join("\n").slice(0, 2000),
      date: start.date,
      endDate: end.date > start.date ? end.date : null,
      startTime: start.time,
      endTime: end.time && (end.date > start.date || end.time > (start.time ?? "")) ? end.time : null,
    });
  };

  const events = calendar.getAllSubcomponents("vevent").map((component) => new ICAL.Event(component));
  const masters = new Map(events.filter((event) => !event.isRecurrenceException()).map((event) => [event.uid, event]));
  // A changed repetition replaces the one its repeating event would give; alone in the file it is an event of its own.
  for (const event of events) {
    if (!event.isRecurrenceException()) continue;
    const master = masters.get(event.uid);
    if (master?.isRecurring()) master.relateException(event);
    else if (event.startDate) add(event, event.startDate, event.endDate, `${event.uid}#${event.recurrenceId}`);
  }
  for (const event of masters.values()) {
    if (!event.startDate) continue;
    if (!event.isRecurring()) { add(event, event.startDate, event.endDate, event.uid); continue; }
    const iterator = event.iterator();
    const last = addDaysToDateString(to, 1);
    for (let step = 0; step < MAX_STEPS; step += 1) {
      const next = iterator.next();
      if (!next || dateOf(next) > last) break;
      const { item, startDate, endDate, recurrenceId } = event.getOccurrenceDetails(next);
      add(item, startDate, endDate, `${event.uid}#${recurrenceId}`);
    }
  }
  return result.sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? "").localeCompare(b.startTime ?? ""));
}

/** Google's export is a zip with one .ics per calendar. Returns the text of every .ics in the file. */
export async function readIcsFiles(file: Blob): Promise<string[]> {
  const buffer = await file.arrayBuffer();
  const view = new DataView(buffer);
  if (buffer.byteLength < 4 || view.getUint32(0, true) !== 0x04034b50) return [new TextDecoder().decode(buffer)];
  // The list of files is at the end of a zip, behind an optional comment.
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("Broken zip file");
  const texts: string[] = [];
  let entry = view.getUint32(end + 16, true);
  for (let index = view.getUint16(end + 10, true); index > 0; index -= 1) {
    const method = view.getUint16(entry + 10, true);
    const size = view.getUint32(entry + 20, true);
    const nameLength = view.getUint16(entry + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(buffer, entry + 46, nameLength));
    const local = view.getUint32(entry + 42, true);
    if (name.toLowerCase().endsWith(".ics")) {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = new Blob([buffer.slice(start, start + size)]);
      texts.push(await (method === 0 ? data.text() : new Response(data.stream().pipeThrough(new DecompressionStream("deflate-raw"))).text()));
    }
    entry += 46 + nameLength + view.getUint16(entry + 30, true) + view.getUint16(entry + 32, true);
  }
  return texts;
}
