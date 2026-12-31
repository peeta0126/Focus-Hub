"use client";

import { useMemo } from "react";
import { SimpleManager, type SimpleEntity, type SimpleField } from "@/components/common/SimpleManager";
import { emptyStringToNull } from "@/lib/date";
import { Icon } from "@/components/common/Icon";
import { usePreferences } from "@/lib/usePreferences";
import "../collection.css";

const initial: SimpleEntity[] = [];

function eventMeta(item: SimpleEntity) {
  const startTime = String(item.startTime ?? "");
  const endTime = String(item.endTime ?? "");
  const time = startTime && endTime ? `${startTime}–${endTime}` : startTime || (endTime ? `종료 ${endTime}` : "시간 미정");
  return `${item.eventDate} · ${time}${item.sourceTaskId ? " · 할 일 연동" : ""}`;
}

export default function PlannerPage() {
  const { categories, colorOf } = usePreferences();
  const fields = useMemo((): SimpleField[] => [{ key: "title", label: "일정 이름", required: true, placeholder: "일정 이름 입력" }, { key: "eventDate", label: "날짜", type: "date", required: true }, { key: "startTime", label: "시작 시간", type: "time" }, { key: "endTime", label: "종료 시간", type: "time" }, { key: "category", label: "카테고리", type: "select", options: categories.map((item) => item.name) }, { key: "description", label: "메모", type: "textarea", more: true }, { key: "sourceTaskId", label: "", type: "hidden" }], [categories]);
  return <main className="page-wrap planner-page"><div className="page-heading"><div><h1>캘린더</h1><p>하루의 흐름을 보고, 다음 일정을 계획하세요.</p></div><span className="mobile-page-icon planner-heading-icon"><Icon name="calendar" /></span></div><SimpleManager table="events" colorOf={colorOf} initial={initial} emptyText="이번 주 일정이 비어 있어요." mobileTimeline fields={fields} renderMeta={eventMeta} toDatabase={(item, userId) => ({ id: item.id, user_id: userId, title: item.title, description: item.description, event_date: item.eventDate, start_time: emptyStringToNull(item.startTime), end_time: emptyStringToNull(item.endTime), category: item.category })} isItemLocked={(item) => Boolean(item.sourceTaskId)} lockedItemMessage="할 일에서 수정하세요" /></main>;
}
