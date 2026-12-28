import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

/**
 * The signed-in user, read from the access token after verifying its signature. This avoids a round trip to the
 * Auth server on every page view; row-level security still guards the data. A session revoked elsewhere stays
 * readable until its token expires, so use auth.getUser() for sensitive steps such as resetting a password.
 */
export async function getSignedInUser(supabase: SupabaseClient) {
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  return { user: claims?.sub ? { id: claims.sub, email: claims.email, user_metadata: claims.user_metadata } : null, error };
}

export async function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const cookieStore = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(items) {
        try {
          items.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Component에서는 쿠키 쓰기가 불가능하므로 proxy가 갱신합니다.
        }
      },
    },
  });
}
