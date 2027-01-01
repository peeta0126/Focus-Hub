import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "./supabase/client";

export type Session = { supabase: SupabaseClient; userId: string } | { error: string };

/** The signed-in person's client, or a message to show. */
export async function getSession(): Promise<Session> {
  const supabase = createClient();
  if (!supabase) return { error: "데이터베이스 연결 설정을 확인해주세요." };
  const { data: { user }, error } = await supabase.auth.getUser();
  return error || !user ? { error: "로그인 정보를 확인하지 못했습니다." } : { supabase, userId: user.id };
}
