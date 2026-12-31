"use client";

import Link from "next/link";
import { Icon } from "@/components/common/Icon";
import { primaryNavigation } from "@/components/layout/navigation";
import { useState } from "react";
import { LibraryEditor } from "@/components/preferences/LibraryEditor";
import { libraryHref } from "@/lib/preferences";
import { usePreferences } from "@/lib/usePreferences";
import "../collection.css";

export default function MorePage() {
  const { library } = usePreferences();
  const [editing, setEditing] = useState(false);
  const items = [...primaryNavigation, ...library.map((item) => ({ href: libraryHref(item.id), label: item.name, icon: item.icon, group: "라이브러리" }))];
  return <main className="page-wrap"><div className="page-heading"><div><span className="eyebrow">YOUR WORKSPACE</span><h1>모든 공간</h1><p>계획부터 기록까지, 필요한 곳으로 이동하세요.</p></div><button type="button" className="button" onClick={() => setEditing(true)}>라이브러리 편집</button></div><div className="more-grid">{items.map((item) => <Link href={item.href} className="card more-link" key={item.href}><span className="more-link-icon"><Icon name={item.icon} /></span><div><strong>{item.label}</strong><small>{item.group}</small></div><Icon name="chevron-right" /></Link>)}<Link href="/settings" className="card more-link"><span className="more-link-icon"><Icon name="settings" /></span><div><strong>설정</strong><small>테마와 기본 환경</small></div><Icon name="chevron-right" /></Link></div>{editing && <LibraryEditor onClose={() => setEditing(false)} />}</main>;
}
