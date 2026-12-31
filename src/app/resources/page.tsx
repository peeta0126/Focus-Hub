"use client";

import { SimpleManager, type SimpleEntity, type SimpleField } from "@/components/common/SimpleManager";
import { LibraryTitle } from "@/components/preferences/LibraryTitle";
import { LIBRARY_CATEGORY_PREFIX } from "@/lib/preferences";
import "../collection.css";
const initial: SimpleEntity[] = [];
const fields: SimpleField[] = [
  { key: "title", label: "자료 이름", required: true, placeholder: "자료 이름 입력" },
  { key: "url", label: "링크", type: "url", required: true, placeholder: "링크 입력" },
  { key: "category", label: "분류", type: "select", options: ["개발", "디자인", "AI", "취업", "학습", "Blender", "기타"] },
  { key: "favorite", label: "즐겨찾기", type: "toggle" },
  { key: "description", label: "설명", type: "textarea", more: true },
  { key: "tags", label: "태그", placeholder: "쉼표로 나눠 입력", more: true },
];
/** Records of pages the person made share this table and have their own page. */
const include = (row: Record<string, unknown>) => !String(row.category).startsWith(LIBRARY_CATEGORY_PREFIX);
export default function ResourcesPage() { return <main className="page-wrap"><div className="page-heading"><div><LibraryTitle id="resources" fallback="자료 모음" /><p>다시 찾고 싶은 개발 자료와 영감을 한곳에 모으세요.</p></div></div><SimpleManager table="resources" include={include} initial={initial} emptyText="유용한 자료를 저장해보세요." fields={fields} renderMeta={(item) => `${item.favorite === "true" ? "★ " : ""}${item.category}`} toDatabase={(item, userId) => ({ id: item.id, user_id: userId, title: item.title, url: item.url, description: item.description, category: item.category, tags: String(item.tags).split(",").map((tag) => tag.trim()).filter(Boolean), favorite: item.favorite === "true" })} /></main>; }
