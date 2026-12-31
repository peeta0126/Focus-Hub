"use client";

import { useState } from "react";
import { Icon } from "@/components/common/Icon";
import { usePreferences } from "@/lib/usePreferences";
import { CategoryEditor } from "./CategoryEditor";
import { LibraryEditor } from "./LibraryEditor";

/** Settings: what the person set up, with a button to change it. */
export function PreferenceCards() {
  const { categories, library } = usePreferences();
  const [editing, setEditing] = useState<"categories" | "library" | null>(null);
  return <>
    <section className="card card-pad"><div className="card-header"><h2 className="card-title">카테고리와 색</h2><button type="button" className="card-action" onClick={() => setEditing("categories")}>카테고리 편집</button></div><div className="preference-tags">{categories.map((item) => <span key={item.name} className="highlighted" data-hl={item.color}>{item.name}</span>)}</div></section>
    <section className="card card-pad"><div className="card-header"><h2 className="card-title">라이브러리</h2><button type="button" className="card-action" onClick={() => setEditing("library")}>라이브러리 편집</button></div><div className="preference-tags">{library.length ? library.map((item) => <span key={item.id}><Icon name={item.icon} />{item.name}</span>) : <span>메뉴에 넣은 항목이 없어요.</span>}</div></section>
    {editing === "categories" && <CategoryEditor onClose={() => setEditing(null)} />}
    {editing === "library" && <LibraryEditor onClose={() => setEditing(null)} />}
  </>;
}
