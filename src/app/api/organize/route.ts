import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDaysToDateString, DEFAULT_TIME_ZONE, getLocalDateString } from "@/lib/date";
import { fetchEventsOverlapping } from "@/lib/events";
import { looksLikeDeletion, ORGANIZE_MAX_LENGTH, validDate, type DeletionRequest, type OrganizeResponse } from "@/lib/organize";
import { DEFAULT_ORGANIZE_MODEL, matchEventsWithAI, organizeWithAI, searchWithAI } from "@/lib/organize-ai";
import { parseWithRules } from "@/lib/organize-rules";
import { readPreferences } from "@/lib/preferences";
import { createClient } from "@/lib/supabase/server";

/** Seconds the host lets this route run; a web search takes far longer than plain sorting. */
export const maxDuration = 60;

function safeTimeZone(value: unknown) {
  if (typeof value !== "string") return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

/** Without a stated period, look from a month ago onwards: people rarely mean older events. */
const DELETE_LOOKBACK_DAYS = 30;
/** Most events one delete request is compared with. */
const DELETE_CANDIDATES = 300;

/** Finds the events the person wants deleted. It only looks them up; the dashboard deletes. */
async function findRemoval(supabase: SupabaseClient, userId: string, requests: DeletionRequest[], today: string, apiKey: string, model: string): Promise<NonNullable<OrganizeResponse["removal"]>> {
  const found = await Promise.all(requests.map(async (request) => {
    const from = validDate(request.from);
    const { events, error } = await fetchEventsOverlapping(supabase, userId, from ?? addDaysToDateString(today, -DELETE_LOOKBACK_DAYS), validDate(request.to) ?? "9999-12-31");
    if (error) throw error;
    // An event made from a task goes away with its task, not on its own.
    return matchEventsWithAI(request, events.filter((event) => !event.sourceTaskId).slice(0, DELETE_CANDIDATES), apiKey, model);
  }));
  return {
    events: [...new Map(found.flat().map((event) => [event.id, event])).values()],
    missing: requests.filter((_, index) => !found[index].length).map((request) => request.target),
  };
}

/** Counts one paid request for the signed-in person; the database holds the daily limits. Any doubt means no. */
async function claimAiUse(supabase: SupabaseClient, kind: "organize" | "search"): Promise<"ok" | "used-up" | "unknown"> {
  const { data, error } = await supabase.rpc("claim_ai_use", { use_kind: kind });
  if (error || typeof data !== "number") { console.error("Failed to count AI use", error); return "unknown"; }
  return data < 0 ? "used-up" : "ok";
}

export async function POST(request: Request) {
  // Only signed-in users may spend the API key.
  const supabase = await createClient();
  if (!supabase) return fail("데이터베이스 연결 설정을 확인해주세요.", 500);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail("로그인이 필요해요.", 401);

  let body: { text?: unknown; timeZone?: unknown; search?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail("요청 형식이 올바르지 않아요.", 400);
  }
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return fail("정리할 내용을 붙여넣어 주세요.", 400);
  if (text.length > ORGANIZE_MAX_LENGTH) return fail(`한 번에 ${ORGANIZE_MAX_LENGTH.toLocaleString()}자까지 정리할 수 있어요.`, 400);

  const timeZone = safeTimeZone(body.timeZone);
  const categories = readPreferences(user.user_metadata).categories.map((item) => item.name);
  const today = getLocalDateString(timeZone);
  const withRules = (notice: string) => NextResponse.json({ items: parseWithRules(text, today, categories), source: "rules", notice } satisfies OrganizeResponse);

  const apiKey = process.env.OPENAI_API_KEY;
  if (body.search === true) {
    // The free parser cannot look anything up, so a failed search is reported instead of replaced.
    if (!apiKey) return fail("인터넷 검색은 AI 키가 있어야 쓸 수 있어요.", 503);
    const claim = await claimAiUse(supabase, "search");
    if (claim === "used-up") return fail("오늘 쓸 수 있는 인터넷 검색을 다 썼어요. 내일 다시 쓸 수 있어요.", 429);
    if (claim === "unknown") return fail("사용 횟수를 확인하지 못했어요. 잠시 뒤 다시 시도해주세요.", 503);
    try {
      const { items, message } = await searchWithAI(text, today, timeZone, apiKey, process.env.OPENAI_MODEL || DEFAULT_ORGANIZE_MODEL);
      const notice = items.length ? `인터넷에서 찾은 내용이에요. 등록 전에 출처에서 날짜를 확인하세요. ${message}` : message || "조건에 맞는 일정을 찾지 못했어요.";
      return NextResponse.json({ items, source: "search", notice: notice.trim() } satisfies OrganizeResponse);
    } catch (error) {
      console.error("AI search failed", error);
      return fail("인터넷 검색에 실패했어요. 잠시 뒤 다시 시도해주세요.", 502);
    }
  }
  // The free parser cannot delete, and would add "… 삭제" as a new task.
  let deleting = looksLikeDeletion(text);
  if (!apiKey && deleting) return fail("일정 삭제는 AI 키가 있어야 쓸 수 있어요. 캘린더에서 직접 지워주세요.", 503);
  if (!apiKey) return withRules("AI 키가 설정되지 않아 기본 규칙으로 정리했어요. 내용을 확인해주세요.");

  const claim = await claimAiUse(supabase, "organize");
  if (claim !== "ok") {
    const reason = claim === "used-up" ? "오늘 쓸 수 있는 AI 정리를 다 썼어요." : "AI 사용 횟수를 확인하지 못했어요.";
    if (deleting) return fail(`${reason} 캘린더에서 직접 지워주세요.`, claim === "used-up" ? 429 : 503);
    return withRules(`${reason} 대신 기본 규칙으로 정리했으니 내용을 확인해주세요.`);
  }

  try {
    const model = process.env.OPENAI_MODEL || DEFAULT_ORGANIZE_MODEL;
    const { items, deletions } = await organizeWithAI(text, today, timeZone, apiKey, model, categories);
    if (!deletions.length) return NextResponse.json({ items, source: "ai" } satisfies OrganizeResponse);
    deleting = true;
    const removal = await findRemoval(supabase, user.id, deletions, today, apiKey, model);
    return NextResponse.json({ items, source: "ai", removal } satisfies OrganizeResponse);
  } catch (error) {
    if (deleting) {
      console.error("AI delete lookup failed", error);
      return fail("삭제할 일정을 찾지 못했어요. 지워진 일정은 없어요. 잠시 뒤 다시 시도해주세요.", 502);
    }
    console.error("AI organize failed; falling back to rules", error);
    return withRules("AI 정리에 실패해서 기본 규칙으로 정리했어요. 내용을 확인해주세요.");
  }
}
