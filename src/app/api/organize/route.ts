import { NextResponse } from "next/server";
import { DEFAULT_TIME_ZONE, getLocalDateString } from "@/lib/date";
import { ORGANIZE_MAX_LENGTH, type OrganizeResponse } from "@/lib/organize";
import { DEFAULT_ORGANIZE_MODEL, organizeWithAI, searchWithAI } from "@/lib/organize-ai";
import { parseWithRules } from "@/lib/organize-rules";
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
  const today = getLocalDateString(timeZone);
  const withRules = (notice: string) => NextResponse.json({ items: parseWithRules(text, today), source: "rules", notice } satisfies OrganizeResponse);

  const apiKey = process.env.OPENAI_API_KEY;
  if (body.search === true) {
    // The free parser cannot look anything up, so a failed search is reported instead of replaced.
    if (!apiKey) return fail("인터넷 검색은 AI 키가 있어야 쓸 수 있어요.", 503);
    try {
      const { items, message } = await searchWithAI(text, today, timeZone, apiKey, process.env.OPENAI_MODEL || DEFAULT_ORGANIZE_MODEL);
      const notice = items.length ? `인터넷에서 찾은 내용이에요. 등록 전에 출처에서 날짜를 확인하세요. ${message}` : message || "조건에 맞는 일정을 찾지 못했어요.";
      return NextResponse.json({ items, source: "search", notice: notice.trim() } satisfies OrganizeResponse);
    } catch (error) {
      console.error("AI search failed", error);
      return fail("인터넷 검색에 실패했어요. 잠시 뒤 다시 시도해주세요.", 502);
    }
  }
  if (!apiKey) return withRules("AI 키가 설정되지 않아 기본 규칙으로 정리했어요. 내용을 확인해주세요.");

  try {
    const items = await organizeWithAI(text, today, timeZone, apiKey, process.env.OPENAI_MODEL || DEFAULT_ORGANIZE_MODEL);
    return NextResponse.json({ items, source: "ai" } satisfies OrganizeResponse);
  } catch (error) {
    console.error("AI organize failed; falling back to rules", error);
    return withRules("AI 정리에 실패해서 기본 규칙으로 정리했어요. 내용을 확인해주세요.");
  }
}
