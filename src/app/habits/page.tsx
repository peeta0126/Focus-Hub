"use client";

import { SimpleManager, type SimpleEntity, type SimpleField } from "@/components/common/SimpleManager";
import { MonthlyHabitTracker } from "@/components/habits/MonthlyHabitTracker";
import { PageHeading } from "@/components/layout/PageHeading";
import { endHabit } from "@/lib/habits";
import "../collection.css";

const initial: SimpleEntity[] = [];
const fields: SimpleField[] = [
  { key: "title", label: "습관 이름", required: true, placeholder: "습관 입력" },
  { key: "icon", label: "그림", type: "emoji", options: ["✅", "📚", "💧", "🏃", "🧘", "💊", "🛌", "🥗", "✍️", "🎯"] },
  { key: "frequency", label: "얼마나 자주", type: "select", options: ["daily", "weekly"] },
  { key: "targetCount", label: "일주일에 몇 번", type: "number", unit: "번", min: 1, max: 7, showWhen: { key: "frequency", value: "weekly" } },
];

const isActive = (row: Record<string, unknown>) => row.active !== false;
const removal = { question: (title: string) => `“${title}” 습관을 삭제할까요? 오늘부터 목록에서 빠지고, 어제까지의 기록은 남아요.`, done: "습관을 삭제했어요. 지난 기록은 그대로 남아요.", run: endHabit };

export default function HabitsPage() {
  return <main className="page-wrap habits-page"><PageHeading title="습관">작은 반복을 꾸준히 기록하세요.</PageHeading><div className="plain-sections"><MonthlyHabitTracker /><section className="habit-manager-section"><div className="section-heading"><h2>습관 목록</h2><p>습관을 추가하고 고쳐요.</p></div><SimpleManager table="habits" include={isActive} removal={removal} initial={initial} emptyText="관리할 습관을 추가해보세요." fields={fields} renderMeta={(item) => `${item.icon} ${item.frequency === "weekly" ? `일주일에 ${item.targetCount}번` : "매일"}`} toDatabase={(item, userId) => ({ id: item.id, user_id: userId, title: item.title, icon: item.icon, frequency: item.frequency, target_count: item.targetCount, active: typeof item.active === "boolean" ? item.active : true })} /></section></div></main>;
}
