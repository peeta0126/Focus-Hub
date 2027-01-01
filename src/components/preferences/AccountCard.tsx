"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Modal } from "@/components/common/Modal";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { authErrorMessage } from "@/lib/auth";
import { turnOffReminders } from "@/lib/push";
import { createClient } from "@/lib/supabase/client";

export function AccountCard() {
  const [leaving, setLeaving] = useState(false);
  return <section className="card card-pad">
    <div className="card-header"><h2 className="card-title">계정</h2></div>
    <div className="account-actions"><LogoutButton className="button" /><button type="button" className="button danger" onClick={() => setLeaving(true)}>회원 탈퇴</button></div>
    <p className="editor-hint"><Link href="/privacy">개인정보 처리방침</Link></p>
    {leaving && <DeleteAccountDialog onClose={() => setLeaving(false)} />}
  </section>;
}

function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const leave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      const email = (await supabase?.auth.getUser())?.data.user?.email;
      if (!supabase || !email) { setError("로그인 정보를 확인하지 못했습니다."); return; }
      // The database deletes only right after the password was entered.
      const { error: passwordError } = await supabase.auth.signInWithPassword({ email, password });
      if (passwordError) { setError(passwordError.code === "invalid_credentials" ? "비밀번호가 맞지 않아요." : authErrorMessage(passwordError)); return; }
      const { error: deleteError } = await supabase.rpc("delete_own_account");
      if (deleteError) { console.error("Failed to delete the account", deleteError); setError("탈퇴하지 못했어요. 지워진 기록은 없어요. 잠시 뒤 다시 시도해주세요."); return; }
      await turnOffReminders().catch(() => undefined);
      // The account is gone, so this only clears what the browser kept.
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      window.location.replace("/login?deleted=1");
    } catch (reason) {
      console.error("Failed to delete the account", reason);
      setError("연결이 끊겨서 탈퇴가 끝났는지 확인하지 못했어요. 새로고침해서 확인해주세요.");
    } finally {
      setBusy(false);
    }
  };

  return <Modal open title="회원 탈퇴" onClose={() => { if (!busy) onClose(); }}>
    <form className="form-grid" onSubmit={leave}>
      <p className="editor-hint">계정과 일정, 할 일, 습관, 목표, 노트, 자료가 모두 바로 지워지고 <strong>되돌릴 수 없어요.</strong></p>
      <div className="field"><label htmlFor="leave-password">비밀번호</label><input id="leave-password" type="password" className="input" autoComplete="current-password" required value={password} disabled={busy} onChange={(event) => setPassword(event.target.value)} /></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="button" disabled={busy} onClick={onClose}>취소</button><button type="submit" className="button danger" disabled={busy || !password}>{busy ? "지우는 중…" : "모두 지우고 탈퇴"}</button></div>
    </form>
  </Modal>;
}
