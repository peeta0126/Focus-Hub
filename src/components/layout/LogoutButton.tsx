"use client";

import { useState } from "react";
import { turnOffReminders } from "@/lib/push";
import { createClient } from "@/lib/supabase/client";

export function LogoutButton({ className = "logout-button" }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const logout = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      if (!supabase) throw new Error("Supabase is not configured");
      await turnOffReminders().catch((reason: unknown) => console.error("Failed to stop reminders", reason));
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;
      window.location.replace("/login");
    } catch (reason) {
      console.error("Failed to sign out", reason);
      setError("로그아웃하지 못했습니다. 다시 시도해주세요.");
    } finally {
      setBusy(false);
    }
  };

  return <><button type="button" className={className} onClick={logout} disabled={busy}>{busy ? "로그아웃 중…" : "로그아웃"}</button>{error && <p className="logout-error" role="alert">{error}</p>}</>;
}
