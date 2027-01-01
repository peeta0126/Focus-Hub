import { NextResponse } from "next/server";
import { googleFeedUrl } from "@/lib/calendar-feed";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

/** The host refuses larger answers; the .ics file works for bigger calendars. */
const MAX_BYTES = 4_000_000;
const TIMEOUT_MS = 15_000;

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/** Fetches a Google calendar for the browser, which may not read it directly. The address is a secret: never store or log it. */
export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return fail("데이터베이스 연결 설정을 확인해주세요.", 500);
  const { user } = await getSignedInUser(supabase);
  if (!user) return fail("로그인이 필요해요.", 401);

  const body = await request.json().catch(() => null) as { url?: unknown } | null;
  const url = typeof body?.url === "string" ? googleFeedUrl(body.url) : null;
  if (!url) return fail("Google 캘린더의 iCal 주소가 아니에요. https://calendar.google.com/calendar/ical/ 로 시작하는 주소를 넣어주세요.", 400);

  try {
    const response = await fetch(url, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.status !== 200 || !response.body) return fail("캘린더를 열지 못했어요. 주소가 맞는지 확인해주세요.", 502);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength;
      if (size > MAX_BYTES) return fail("캘린더가 너무 커요. 파일로 내보내서 가져와 주세요.", 413);
      chunks.push(chunk);
    }
    return new NextResponse(Buffer.concat(chunks), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Failed to fetch a calendar feed", error instanceof Error ? error.name : "unknown");
    return fail("Google 캘린더에 연결하지 못했어요. 잠시 뒤 다시 시도해주세요.", 502);
  }
}
