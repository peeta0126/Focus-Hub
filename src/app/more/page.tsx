"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/common/Icon";
import { primaryNavigation } from "@/components/layout/navigation";
import { PageHeading } from "@/components/layout/PageHeading";
import { LibraryEditor } from "@/components/preferences/LibraryEditor";
import { libraryHref } from "@/lib/preferences";
import { usePreferences } from "@/lib/usePreferences";
import "../collection.css";

export default function MorePage() {
  const { library } = usePreferences();
  const [editing, setEditing] = useState(false);
  const link = (href: string, label: string, icon: Parameters<typeof Icon>[0]["name"]) => <Link href={href} className="more-link" key={href}><span className="more-link-icon"><Icon name={icon} /></span><strong>{label}</strong><Icon name="chevron-right" /></Link>;
  return <main className="page-wrap">
    <PageHeading title="더보기">목표와 기록, 설정이 여기 있어요.</PageHeading>
    <div className="plain-sections more-sections">
      <section className="card card-pad"><div className="card-header"><h2 className="card-title">메뉴</h2></div>{primaryNavigation.filter((item) => item.href !== "/").map((item) => link(item.href, item.label, item.icon))}{link("/settings", "설정", "settings")}</section>
      <section className="card card-pad"><div className="card-header"><h2 className="card-title">라이브러리</h2><button type="button" className="card-action" onClick={() => setEditing(true)}>라이브러리 편집</button></div>{library.map((item) => link(libraryHref(item.id), item.name, item.icon))}{!library.length && <p className="day-empty">자료를 모아 둘 곳을 만들어보세요.</p>}</section>
    </div>
    {editing && <LibraryEditor onClose={() => setEditing(false)} />}
  </main>;
}
