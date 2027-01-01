"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import { SimpleManager, type SimpleEntity, type SimpleField } from "@/components/common/SimpleManager";
import { LibraryTitle } from "@/components/preferences/LibraryTitle";
import { libraryCategory } from "@/lib/preferences";
import { usePreferences } from "@/lib/usePreferences";
import { PageHeading } from "@/components/layout/PageHeading";
import "../../collection.css";

const initial: SimpleEntity[] = [];
const fields: SimpleField[] = [
  { key: "title", label: "제목", required: true, placeholder: "제목 입력" },
  { key: "description", label: "내용", type: "textarea" },
  { key: "url", label: "링크", type: "url", more: true },
  { key: "tags", label: "태그", placeholder: "쉼표로 나눠 입력", more: true },
];

/** A page the person added to the library: a list of titled records. */
export default function LibraryPage() {
  const { id } = useParams<{ id: string }>();
  const { library } = usePreferences();
  const known = library.some((item) => item.id === id);
  const include = useMemo(() => (row: Record<string, unknown>) => row.category === libraryCategory(id), [id]);
  return <main className="page-wrap">
    <PageHeading title={<LibraryTitle id={id} fallback="라이브러리" />}>{known ? "필요한 내용을 자유롭게 모아 두세요." : "메뉴에 없는 항목이에요."}</PageHeading>{!known && <Link className="button" href="/settings">설정에서 보기</Link>}
    {known && <div className="plain-sections"><SimpleManager key={id} table="resources" entityLabel="기록" initial={initial} include={include} emptyText="첫 기록을 추가해보세요." fields={fields} renderMeta={(item) => String(item.tags)} toDatabase={(item, userId) => ({ id: item.id, user_id: userId, title: item.title, url: item.url, description: item.description, category: libraryCategory(id), tags: String(item.tags).split(",").map((tag) => tag.trim()).filter(Boolean) })} /></div>}
  </main>;
}
