import { addDaysToDateString } from "./date";
import { DEFAULT_CATEGORY_NAMES, normalizeItems, type OrganizedItem } from "./organize";

/**
 * Free, offline organizer: finds dates and times with patterns and sorts each line
 * into a task or an event. Used when no AI key is set or the AI call fails.
 */

const WEEKDAYS = "일월화수목금토";
const EVENT_WORDS = /여행|회의|미팅|수업|약속|모임|면접|병원|진료|예약|생일|공연|콘서트|축제|발표|세미나|출장|결혼식|시험|행사|파티|회식|스터디|캠프|휴가/;
const DEADLINE_WORDS = /까지|마감|제출|신청/;
const URGENT_WORDS = /급함|급해|긴급|중요|꼭|반드시|asap|!!/i;
const RELATIVE_DAYS: Record<string, number> = { 오늘: 0, 내일: 1, 모레: 2, 글피: 3 };

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function weekdayOf(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** A month/day without a year means the next such date; up to 30 days back stays in this year. */
function resolveMonthDay(month: number, day: number, today: string): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const year = Number(today.slice(0, 4));
  const thisYear = `${year}-${pad(month)}-${pad(day)}`;
  return thisYear < addDaysToDateString(today, -30) ? `${year + 1}-${pad(month)}-${pad(day)}` : thisYear;
}

/** A weekday on or after `from`, or in the named week (weeks start on Monday). */
function resolveWeekday(week: string | undefined, weekday: string, from: string): string {
  const target = WEEKDAYS.indexOf(weekday);
  const current = weekdayOf(from);
  if (!week) return addDaysToDateString(from, (target - current + 7) % 7);
  const weeks = /다다음/.test(week) ? 2 : /다음|담/.test(week) ? 1 : 0;
  return addDaysToDateString(from, weeks * 7 + ((target + 6) % 7) - ((current + 6) % 7));
}

function toTime(meridiem: string | undefined, hourText: string, minuteText: string | undefined, half: boolean): string | null {
  let hour = Number(hourText);
  const minute = half ? 30 : Number(minuteText ?? 0);
  if (hour > 24 || minute > 59) return null;
  if (meridiem && /오후|저녁|밤/.test(meridiem) && hour < 12) hour += 12;
  else if (meridiem === "점심" && hour < 6) hour += 12;
  else if (meridiem && /오전|새벽|아침/.test(meridiem) && hour === 12) hour = 0;
  else if (!meridiem && hour >= 1 && hour <= 6) hour += 12; // "3시 회의" usually means the afternoon
  if (hour === 24) hour = 0;
  return `${pad(hour)}:${pad(minute)}`;
}

function cleanLine(raw: string) {
  return raw.trim()
    .replace(/^\[[^\]]{1,20}\]\s*\[(?:오전|오후)\s*\d{1,2}:\d{2}\]\s*/, "") // KakaoTalk export prefix
    .replace(/^(?:\d{1,2}\s*[.)]|[-*•·▪◦►▶✔✓]|\[\s?\]|☐|□)\s*/, "")
    .trim();
}

function isNoise(line: string) {
  return !line
    || /^[-=_~.·\s]+$/.test(line)
    || /^[ㅋㅎㅠㅜ\s!?.]+$/.test(line)
    || /^-*\s*\d{4}년\s*\d{1,2}월\s*\d{1,2}일\s*[월화수목금토일]?요?일?\s*-*$/.test(line); // chat date separators
}

interface Extracted {
  date: string | null;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  rest: string;
}

function extract(line: string, today: string): Extracted {
  let rest = line;
  let date: string | null = null;
  let endDate: string | null = null;
  const take = (pattern: RegExp, handle: (match: RegExpMatchArray) => void) => {
    const match = rest.match(pattern);
    if (!match) return;
    handle(match);
    rest = rest.replace(match[0], " ");
  };

  // Ranges: 1/3~1/5, 1.3-1.5, 1월 3일~5일, 1/3~5
  take(/(\d{1,2})\s*(?:\/|\.|월)\s*(\d{1,2})\s*일?\s*(?:~|〜|–|-|부터)\s*(?:(\d{1,2})\s*(?:\/|\.|월)\s*)?(\d{1,2})\s*일?\s*(?:까지)?/, (match) => {
    const startMonth = Number(match[1]);
    date = resolveMonthDay(startMonth, Number(match[2]), today);
    if (!date) return;
    const endMonth = match[3] ? Number(match[3]) : startMonth;
    let last = `${date.slice(0, 4)}-${pad(endMonth)}-${pad(Number(match[4]))}`;
    if (last < date) last = `${Number(date.slice(0, 4)) + 1}-${pad(endMonth)}-${pad(Number(match[4]))}`;
    endDate = last;
  });
  if (!date) take(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/, (match) => { date = resolveMonthDay(Number(match[1]), Number(match[2]), today); });
  if (!date) take(/(?<![\d:])(\d{1,2})\s*[/.]\s*(\d{1,2})(?![\d:])/, (match) => { date = resolveMonthDay(Number(match[1]), Number(match[2]), today); });
  if (!date) take(/오늘|내일|모레|글피/, (match) => { date = addDaysToDateString(today, RELATIVE_DAYS[match[0]]); });
  // "이번 주 금요일부터 일요일까지": without its own week, the last day is the next such weekday.
  if (!date) take(/(이번\s*주|다다음\s*주|다음\s*주|담주)?\s*([일월화수목금토])요일\s*(?:부터|~|〜|–|-)\s*(이번\s*주|다다음\s*주|다음\s*주|담주)?\s*([일월화수목금토])요일\s*(?:까지)?/, (match) => {
    const first = resolveWeekday(match[1], match[2], today);
    const last = match[3] ? resolveWeekday(match[3], match[4], today) : resolveWeekday(undefined, match[4], first);
    date = first;
    if (last > first) endDate = last;
  });
  if (!date) take(/(이번\s*주|다다음\s*주|다음\s*주|담주)?\s*([일월화수목금토])요일/, (match) => { date = resolveWeekday(match[1], match[2], today); });

  const times: string[] = [];
  let firstMeridiem: string | undefined;
  const timePattern = /(오전|오후|아침|점심|저녁|밤|새벽)?\s*(\d{1,2})\s*(?::\s*(\d{2})|시(?!간)\s*(?:(\d{1,2})\s*분|(반))?)/;
  for (let index = 0; index < 2; index += 1) {
    take(timePattern, (match) => {
      const meridiem = match[1] ?? (index === 1 ? firstMeridiem : undefined);
      if (index === 0) firstMeridiem = match[1];
      const time = toTime(meridiem, match[2], match[3] ?? match[4], Boolean(match[5]));
      if (time) times.push(time);
    });
  }

  return { date, endDate, startTime: times[0] ?? null, endTime: times[1] ?? null, rest };
}

function cleanTitle(rest: string, fallback: string) {
  const title = rest
    .replace(/\s*(?:~|〜|–|부터|까지)\s*/g, " ")
    .replace(/\(\s*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:에는|에|은|는|-)\s+/, "")
    .replace(/^[,.:·\-\s]+|[,.:·\-\s]+$/g, "")
    .trim();
  return title || fallback;
}

function taskCategory(line: string) {
  if (/시험|자격증|필기|실기|토익|토플|컴활|정처기|오픽/.test(line)) return "시험";
  if (/과제|레포트|리포트|숙제|제출/.test(line)) return "과제";
  return "개인";
}

function eventCategory(line: string) {
  if (/여행|휴가|캠프/.test(line)) return "여행";
  if (/수업|강의/.test(line)) return "수업";
  if (/시험|자격증|필기|실기|토익|토플|컴활|정처기|오픽/.test(line)) return "시험";
  if (/회의|미팅|세미나/.test(line)) return "회의";
  if (/약속|모임|회식|파티/.test(line)) return "약속";
  return "일정";
}

const NUMBERED = /^\s*\d{1,2}\s*[.)]\s*/;
const BULLET = /^\s*(?:[-*•·▪◦►▶✔✓]|\[\s?\]|☐|□)\s*/;

interface ListLine {
  text: string;
  /** A bullet or indented line: belongs to the heading above it. */
  sub: boolean;
  /** Written with a number or bullet, i.e. part of a list. */
  marked: boolean;
}

const TITLE_LIMIT = 30;

/** Keeps the to-do list readable: a long line becomes a short title, with the full line kept in the memo. */
function shortenTitle(full: string): { title: string; memo: string } {
  if (full.length <= TITLE_LIMIT) return { title: full, memo: "" };
  const breaks = [/\s(?:해서|하면|하고|한 뒤|한 후|후)\s/, /,\s/]
    .map((pattern) => full.search(pattern))
    .filter((index) => index >= 6);
  const cut = breaks.length ? Math.min(...breaks) : -1;
  const head = (cut > 0 ? full.slice(0, cut) : full).trim();
  return { title: head.length > TITLE_LIMIT ? `${head.slice(0, TITLE_LIMIT - 1).trim()}…` : head, memo: full };
}

const REPEATS = { 매일: "daily", 매주: "weekly", 매달: "monthly", 매월: "monthly" } as const;

/** "매달 25일" has no month to read a date from: the next 25th. */
function nextDayOfMonth(day: number, today: string): string | null {
  const [year, month] = today.split("-").map(Number);
  for (let step = 0; step < 12; step += 1) {
    const date = new Date(Date.UTC(year, month - 1 + step, day));
    const text = date.toISOString().slice(0, 10);
    if (date.getUTCDate() === day && text >= today) return text;
  }
  return null;
}

function toItem(source: string, today: string, group: string): OrganizedItem {
  const word = source.match(/(매일|매주|매달|매월)(?=\s)/)?.[1] as keyof typeof REPEATS | undefined;
  const monthDay = word && REPEATS[word] === "monthly" ? source.match(/(?:매달|매월)\s+(\d{1,2})일(?:에|마다)?/) : null;
  const repeat = word ? REPEATS[word] : "none";
  const line = word ? source.replace(monthDay?.[0] ?? word, " ").replace(/\s+/g, " ").trim() : source;
  const found = extract(line, today);
  if (word) found.date = (monthDay && nextDayOfMonth(Number(monthDay[1]), today)) || found.date || today;
  const { title, memo } = shortenTitle(cleanTitle(found.rest, line));
  const isEvent = Boolean(found.endDate)
    || (Boolean(found.date) && !DEADLINE_WORDS.test(line) && (Boolean(found.startTime) || EVENT_WORDS.test(line)));
  return {
    kind: isEvent ? "event" : "task",
    title,
    group,
    suggested: false,
    date: found.date,
    endDate: isEvent ? found.endDate : null,
    startTime: found.startTime,
    endTime: isEvent ? found.endTime : null,
    category: isEvent ? eventCategory(line) : taskCategory(line),
    priority: URGENT_WORDS.test(line) ? "high" : "medium",
    memo,
    repeat,
    repeatUntil: null,
  };
}

export function parseWithRules(text: string, today: string, categories = DEFAULT_CATEGORY_NAMES): OrganizedItem[] {
  const lines: ListLine[] = text.split(/\r?\n/)
    .map((raw) => ({ text: cleanLine(raw), sub: BULLET.test(raw) || /^\s{2,}\S/.test(raw), marked: NUMBERED.test(raw) || BULLET.test(raw) }))
    .filter((line) => !isNoise(line.text));

  // Prose (a notice, an announcement): finding the actions needs AI, so keep it whole as one note.
  const sentences = lines.filter((line) => line.text.length > 30 || /(니다|세요|해요|어요|아요|바랍니다)[.!~)]*$/.test(line.text)).length;
  if (!lines.some((line) => line.marked) && sentences >= 2) {
    return normalizeItems([{
      kind: "note", title: lines[0]?.text.slice(0, 40) ?? "붙여넣은 메모", group: "", suggested: true,
      date: null, endDate: null, startTime: null, endTime: null, category: "메모", priority: "medium",
      memo: lines.map((line) => line.text).join("\n"),
    }], categories);
  }

  const items: OrganizedItem[] = [];
  let group = "";
  lines.forEach((line, index) => {
    if (line.sub) { items.push(toItem(line.text, today, group)); return; }
    const hasChildren = lines[index + 1]?.sub ?? false;
    if (!hasChildren) { group = ""; items.push(toItem(line.text, today, "")); return; }
    // A heading with sub-items is a group; it is an item of its own only when it carries a date.
    const heading = extract(line.text, today);
    group = cleanTitle(heading.rest, line.text);
    if (heading.date) items.push(toItem(line.text, today, ""));
  });
  return normalizeItems(items, categories);
}
