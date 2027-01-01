import { z } from "zod";
import { DEFAULT_PREFERENCES, defaultCategory } from "./preferences";

export const DEFAULT_CATEGORY_NAMES = DEFAULT_PREFERENCES.categories.map((item) => item.name);
import type { CalendarEvent } from "./types";

/** Longest paste the organizer accepts, in characters (a long notice or chat still fits). */
export const ORGANIZE_MAX_LENGTH = 6000;

const GROUP_SEPARATOR = " · ";

/** Title saved for a task or event that sits under a heading, e.g. "별빛타로 · 결제 시스템 구축". */
export function itemSaveTitle(item: Pick<OrganizedItem, "title" | "group">): string {
  return item.group ? `${item.group}${GROUP_SEPARATOR}${item.title}`.slice(0, 100) : item.title;
}

/** Splits a saved title back into its heading and the item name, so lists can fold by heading. */
export function splitTaskGroup(title: string): { group: string; name: string } {
  const index = title.indexOf(GROUP_SEPARATOR);
  if (index <= 0 || index > 40) return { group: "", name: title };
  return { group: title.slice(0, index), name: title.slice(index + GROUP_SEPARATOR.length) };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** One thing found in a pasted message: a task, a calendar event, or a note to keep. */
export const organizedItemSchema = z.object({
  kind: z.enum(["task", "event", "note"]),
  title: z.string(),
  /** Heading a sub-item sits under in a nested list (e.g. "별빛타로"), or "". */
  group: z.string(),
  /** True when the item was inferred from prose rather than written as a to-do. */
  suggested: z.boolean(),
  /** Event: first day. Task: due date. Null when the text gives none. */
  date: z.string().nullable(),
  /** Event only: last day of a multi-day event. */
  endDate: z.string().nullable(),
  startTime: z.string().nullable(),
  endTime: z.string().nullable(),
  category: z.string(),
  priority: z.enum(["high", "medium", "low"]),
  /** Task/event: extra details. Note: the note's content. Links and amounts kept verbatim. */
  memo: z.string(),
  /** "매주 월요일 회의": how often it comes back. */
  repeat: z.enum(["none", "daily", "weekly", "monthly"]).optional(),
  /** Last day it may come back, when the text says so. */
  repeatUntil: z.string().nullish(),
});

/** A request to delete events already in the calendar, e.g. "1월 일본 여행 일정 삭제". */
export const deletionRequestSchema = z.object({
  /** What to delete, in the person's words: "일본 여행". */
  target: z.string(),
  /** Days the event must overlap; null when the text gives none. */
  from: z.string().nullable(),
  to: z.string().nullable(),
});

export const organizeResultSchema = z.object({ items: z.array(organizedItemSchema).max(60), deletions: z.array(deletionRequestSchema).max(5) });

export type DeletionRequest = z.infer<typeof deletionRequestSchema>;

export type OrganizedItem = z.infer<typeof organizedItemSchema>;
/** "search": the dates came from the web, so they are always reviewed before saving. */
export type OrganizeSource = "ai" | "rules" | "search";

export interface OrganizeResponse {
  items: OrganizedItem[];
  source: OrganizeSource;
  /** Shown above the preview, e.g. why the free parser was used. */
  notice?: string;
  /** Present when the text asked to delete events. Nothing is deleted yet: the dashboard does that. */
  removal?: {
    /** Calendar events that fit the request. */
    events: CalendarEvent[];
    /** Requests that no event fits. */
    missing: string[];
  };
}

/** Spots a delete command without AI, so the free parser never turns it into a new task. */
export function looksLikeDeletion(text: string): boolean {
  return text.split(/\r?\n/).some((line) => /일정.*(?:삭제|지워|지우|없애|취소)/.test(line) || /(?:삭제\s*해|지워|없애)\s*(?:줘|주세요)[.!~\s]*$/.test(line));
}

export function validDate(value: string | null): string | null {
  if (!value || !DATE.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? value : null;
}

function validTime(value: string | null): string | null {
  if (!value) return null;
  const padded = value.trim().replace(/^(\d):/, "0$1:").slice(0, 5);
  return TIME.test(padded) ? padded : null;
}

/** Clean up model or parser output so the preview only ever holds savable values. */
export function normalizeItems(items: OrganizedItem[], categories = DEFAULT_CATEGORY_NAMES): OrganizedItem[] {
  return items.flatMap((item) => {
    const title = item.title.replace(/\s+/g, " ").trim().slice(0, 100);
    if (!title) return [];
    const group = item.group.replace(/\s+/g, " ").trim().slice(0, 40);
    const memo = item.memo.trim().slice(0, item.kind === "note" ? 3000 : 1000);
    if (item.kind === "note") {
      return [{ ...item, title, group, memo, date: null, endDate: null, startTime: null, endTime: null, category: item.category.trim().slice(0, 20) || "메모", priority: "medium", repeat: "none", repeatUntil: null }];
    }
    const date = validDate(item.date);
    const endDate = item.kind === "event" && date ? validDate(item.endDate) : null;
    const category = item.kind === "task"
      ? (categories.includes(item.category) ? item.category : defaultCategory(categories, "개인"))
      : (item.category.trim().slice(0, 20) || defaultCategory(categories, "일정"));
    return [{
      ...item,
      title,
      group,
      date,
      endDate: endDate && date && endDate > date ? endDate : null,
      startTime: validTime(item.startTime),
      endTime: validTime(item.endTime),
      category,
      memo,
      repeat: date ? item.repeat ?? "none" : "none",
      repeatUntil: date && item.repeatUntil && validDate(item.repeatUntil) && item.repeatUntil > date ? item.repeatUntil : null,
    }];
  });
}
