"use client";

import { useSyncExternalStore } from "react";
import { categoryColor, DEFAULT_PREFERENCES, packPreferences, readPreferences, type Preferences } from "./preferences";
import { createClient } from "./supabase/client";

const listeners = new Set<() => void>();
let current: Preferences = DEFAULT_PREFERENCES;
let started = false;

function publish(next: Preferences) {
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  current = next;
  listeners.forEach((listener) => listener());
}

/** Reads the signed-in session kept by the browser, so showing preferences costs no request. */
function start() {
  if (started) return;
  started = true;
  // Fires right away with the stored session, then on sign-in, sign-out, refresh and updateUser, also from other tabs.
  createClient()?.auth.onAuthStateChange((_event, session) => publish(readPreferences(session?.user.user_metadata, session?.user.created_at)));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  start();
  return () => { listeners.delete(listener); };
}

export function usePreferences(): Preferences & { colorOf: (category: string) => string | undefined } {
  const preferences = useSyncExternalStore(subscribe, () => current, () => DEFAULT_PREFERENCES);
  return { ...preferences, colorOf: (category) => categoryColor(preferences.categories, category) };
}

/** Saves one part and leaves the other as it is in the account. Resolves to an error message, or null. */
export async function savePreferences(part: Partial<Preferences>): Promise<string | null> {
  const supabase = createClient();
  if (!supabase) return "데이터베이스 연결 설정을 확인해주세요.";
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return "로그인 정보를 확인하지 못했습니다.";
  const next = { ...readPreferences(user.user_metadata, user.created_at), ...part };
  const { error } = await supabase.auth.updateUser({ data: packPreferences(next) });
  if (error) { console.error("Failed to save preferences", error); return "저장하지 못했습니다. 다시 시도해주세요."; }
  publish(next);
  return null;
}
