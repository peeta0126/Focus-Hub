"use client";

import { SimpleManager, type SimpleEntity, type SimpleField } from "@/components/common/SimpleManager";
import { LibraryTitle } from "@/components/preferences/LibraryTitle";
import { getLocalDateString } from "@/lib/date";
import { PageHeading } from "@/components/layout/PageHeading";
import "../collection.css";

const initial: SimpleEntity[] = [];
const fields: SimpleField[] = [
  { key: "title", label: "배운 것", required: true, placeholder: "배운 것 입력" },
  { key: "category", label: "분야", type: "select", options: ["JavaScript", "TypeScript", "React", "Next.js", "Node.js", "Network", "Database", "OS", "Algorithm", "Git", "기타"] },
  { key: "description", label: "핵심 내용", type: "textarea" },
  { key: "studyDate", label: "공부한 날", type: "date", initialValue: getLocalDateString(), required: true },
  { key: "code", label: "코드", type: "textarea", more: true },
  { key: "reflection", label: "느낀 점", type: "textarea", more: true },
  { key: "tags", label: "태그", placeholder: "쉼표로 나눠 입력", more: true },
];

export default function CsPage() {
  return <main className="page-wrap"><PageHeading title={<LibraryTitle id="cs" fallback="CS 학습" />}>공부한 핵심 내용과 코드를 나만의 말로 남기세요.</PageHeading><div className="plain-sections"><SimpleManager table="cs_study_logs" initial={initial} emptyText="첫 학습 기록을 작성해보세요." fields={fields} renderMeta={(item) => `${item.category} · ${item.studyDate}`} toDatabase={(item, userId) => ({ id: item.id, user_id: userId, title: item.title, category: item.category, study_date: item.studyDate, key_points: item.description, code: item.code, reflection: item.reflection, tags: String(item.tags).split(",").map((tag) => tag.trim()).filter(Boolean) })} /></div></main>;
}
