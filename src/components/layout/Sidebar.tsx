"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/common/Icon";
import { libraryHref } from "@/lib/preferences";
import { usePreferences } from "@/lib/usePreferences";
import { primaryNavigation } from "./navigation";

export function Sidebar({ onEditLibrary, collapsed, onToggle }: { onEditLibrary: () => void; collapsed: boolean; onToggle: () => void }) {
  const pathname = usePathname();
  const { library } = usePreferences();
  const link = (href: string, label: string, icon: IconName) => {
    const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
    return <Link href={href} className={`nav-link ${active ? "active" : ""}`} aria-current={active ? "page" : undefined} title={label}><Icon name={icon} /><span className="sidebar-copy">{label}</span></Link>;
  };
  return <aside className="sidebar" aria-label="워크스페이스 탐색">
    <div className="brand"><Link href="/" className="brand-title" aria-label="Focus Hub 홈"><span className="brand-mark"><Icon name="target" /></span><span className="sidebar-copy">Focus Hub<span className="brand-caption">PERSONAL WORKSPACE</span></span></Link></div>
    <div className="nav-scroll"><nav aria-label="주 메뉴">{primaryNavigation.map((item, index) => <div key={item.href}>{(index === 0 || item.group !== primaryNavigation[index - 1].group) && <div className="nav-label sidebar-copy">{item.group}</div>}{link(item.href, item.label, item.icon)}</div>)}
      <div className="nav-label nav-label-edit"><span className="sidebar-copy">라이브러리</span><button type="button" onClick={onEditLibrary} aria-label="라이브러리 편집" title="라이브러리 편집"><Icon name="edit" /></button></div>
      {library.map((item) => <div key={item.id}>{link(libraryHref(item.id), item.name, item.icon)}</div>)}
    </nav></div>
    <div className="sidebar-footer"><Link href="/settings" className={`nav-link ${pathname === "/settings" ? "active" : ""}`} aria-current={pathname === "/settings" ? "page" : undefined} title="설정"><Icon name="settings" /><span className="sidebar-copy">설정 및 환경</span></Link><button type="button" className="nav-link sidebar-collapse" aria-label={collapsed ? "사이드바 펼치기" : "사이드바 접기"} aria-expanded={!collapsed} onClick={onToggle}><Icon name="panel" /><span className="sidebar-copy">사이드바 접기</span></button><p className="sidebar-copy sidebar-note">작은 진전이 쌓이는 공간.</p></div>
  </aside>;
}
