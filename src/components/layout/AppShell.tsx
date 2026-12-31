"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/common/Icon";
import { createClient } from "@/lib/supabase/client";
import { AUTH_FORM_PATHS } from "@/lib/auth";
import { libraryHref } from "@/lib/preferences";
import { usePreferences } from "@/lib/usePreferences";
import { Sidebar } from "./Sidebar";
import { MobileBottomNav } from "./MobileBottomNav";
import { ThemeToggle } from "./ThemeToggle";

const LibraryEditor = dynamic(() => import("@/components/preferences/LibraryEditor").then((module) => module.LibraryEditor));

const pathNames: Record<string, string> = { tasks: "할 일 관리", planner: "캘린더", goals: "목표", habits: "습관", notes: "노트", cs: "CS 학습", resources: "자료 모음", more: "더보기", settings: "설정", library: "라이브러리" };

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { library } = usePreferences();
  const [editingLibrary, setEditingLibrary] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const section = library.find((item) => libraryHref(item.id) === pathname)?.name ?? pathNames[pathname.split("/")[1]] ?? "오늘의 대시보드";

  const logout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    setLogoutError("");
    try {
      const supabase = createClient();
      if (!supabase) throw new Error("Supabase is not configured");
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      window.location.replace("/login");
    } catch (error) {
      console.error("Failed to sign out", error);
      setLogoutError("로그아웃하지 못했습니다. 다시 시도해주세요.");
    } finally {
      setIsLoggingOut(false);
    }
  };

  if (AUTH_FORM_PATHS.includes(pathname)) return children;
  return (
    <div className={`app-shell${collapsed ? " sidebar-is-collapsed" : ""}`}>
      <a className="skip-link" href="#workspace-content">본문으로 건너뛰기</a>
      <Sidebar onEditLibrary={() => setEditingLibrary(true)} collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} />
      <div className="main-area">
        <header className="topbar"><div className="topbar-path"><span>내 워크스페이스</span><span aria-hidden="true">/</span><strong>{section}</strong></div><div className="topbar-actions"><ThemeToggle /><Link className="icon-button" href="/settings" aria-label="설정"><Icon name="settings" /></Link><button type="button" className="logout-button" onClick={logout} disabled={isLoggingOut}>{isLoggingOut ? "로그아웃 중…" : "로그아웃"}</button></div></header>
        <header className="mobile-header"><Link href="/" className="mobile-brand" aria-label="Focus Hub 홈"><span className="mobile-brand-mark"><Icon name="target" /></span><span>Focus <b>Hub</b></span></Link><div className="mobile-header-actions"><button type="button" className="logout-button" onClick={logout} disabled={isLoggingOut}>{isLoggingOut ? "처리 중…" : "나가기"}</button><Link className="profile-dot" href="/settings" aria-label="프로필 및 설정">ME</Link></div></header>
        <div id="workspace-content" tabIndex={-1}>{children}</div>
      </div>
      <MobileBottomNav />
      {editingLibrary && <LibraryEditor onClose={() => setEditingLibrary(false)} />}
      {logoutError && <p className="logout-error" role="alert">{logoutError}</p>}
    </div>
  );
}
