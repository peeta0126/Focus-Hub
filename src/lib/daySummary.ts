import type { CalendarEvent } from "./types";

const TITLE_LIMIT = 14;

/** 이 after a final consonant, 가 otherwise; words that do not end in Hangul get 이(가). */
function subject(word: string, shown = word) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${shown}이(가)`;
  return `${shown}${code % 28 ? "이" : "가"}`;
}

function partOfDay(time: string) {
  const hour = Number(time.slice(0, 2));
  if (hour < 6) return "새벽에 ";
  if (hour < 12) return "아침에 ";
  if (hour < 18) return "낮에 ";
  return "저녁에 ";
}

/** Two short sentences for the dashboard header: today's events, then the tasks left. */
export function summarizeDay(events: CalendarEvent[], tasksLeft: number, more: boolean): string[] {
  const [first] = events;
  let day = "오늘은 일정이 없어요.";
  if (events.length > 1) day = `오늘 일정이 ${events.length}개 있어요.`;
  else if (first) {
    const cut = first.title.slice(0, TITLE_LIMIT).trimEnd();
    const title = first.title.length > TITLE_LIMIT ? `${cut}…` : first.title;
    day = first.endDate ? `오늘은 ${title} 기간이에요.` : `${first.startTime ? partOfDay(first.startTime) : "오늘 "}${subject(cut, title)} 있어요.`;
  }
  return [day, tasksLeft ? `할 일은 ${tasksLeft}개${more ? " 넘게" : ""} 남았어요.` : "남은 할 일이 없어요."];
}
