"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/common/Icon";
import { AUTH_FORM_PATHS } from "@/lib/auth";
import { libraryHref } from "@/lib/preferences";
import { usePreferences } from "@/lib/usePreferences";
import { LogoutButton } from "./LogoutButton";
import { Sidebar } from "./Sidebar";
import { MobileBottomNav } from "./MobileBottomNav";
import { ThemeToggle } from "./ThemeToggle";

const LibraryEditor = dynamic(() => import("@/components/preferences/LibraryEditor").then((module) => module.LibraryEditor));

const pathNames: Record<string, string> = { tasks: "할 일", planner: "캘린더", goals: "목표", habits: "습관", notes: "노트", cs: "CS 학습", resources: "자료 모음", more: "더보기", settings: "설정", library: "라이브러리" };

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { library } = usePreferences();
  const [editingLibrary, setEditingLibrary] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const section = library.find((item) => libraryHref(item.id) === pathname)?.name ?? pathNames[pathname.split("/")[1]] ?? "오늘의 대시보드";

  if (AUTH_FORM_PATHS.includes(pathname)) return children;
  return (
    <div className={`app-shell${collapsed ? " sidebar-is-collapsed" : ""}`}>
      <a className="skip-link" href="#workspace-content">본문으로 건너뛰기</a>
      <Sidebar onEditLibrary={() => setEditingLibrary(true)} collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} />
      <div className="main-area">
        <header className="topbar"><div className="topbar-path"><span>Focus Hub</span><span aria-hidden="true">/</span><strong>{section}</strong></div><div className="topbar-actions"><ThemeToggle /><Link className="icon-button" href="/settings" aria-label="설정"><Icon name="settings" /></Link><LogoutButton /></div></header>
        <header className="mobile-header"><Link href="/" className="mobile-brand" aria-label="Focus Hub 홈"><span className="mobile-brand-mark"><Icon name="target" /></span><span>Focus <b>Hub</b></span></Link><div className="mobile-header-actions"><Link className="icon-button" href="/settings" aria-label="설정"><Icon name="settings" /></Link></div></header>
        <div id="workspace-content" tabIndex={-1}>{children}</div>
      </div>
      <MobileBottomNav />
      {editingLibrary && <LibraryEditor onClose={() => setEditingLibrary(false)} />}
    </div>
  );
}
