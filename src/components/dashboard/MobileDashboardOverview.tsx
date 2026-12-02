import Link from "next/link";
import type { DailyGoal, Habit, Task } from "@/lib/types";

/** The dashboard loads at most this many unfinished tasks; a full page is shown as "N+". */
export const TASK_PREVIEW_LIMIT = 30;

export function MobileDashboardOverview({ tasks, goals, habits, todayEventCount }: { tasks: Task[]; goals: DailyGoal[]; habits: Habit[]; todayEventCount: number }) {
  const stats: { href: string; label: string; value: string }[] = [
    { href: "/tasks", label: "남은 할 일", value: `${tasks.length}${tasks.length >= TASK_PREVIEW_LIMIT ? "+" : ""}` },
    { href: "/goals", label: "오늘의 목표", value: `${goals.filter((item) => item.completed).length}/${goals.length}` },
    { href: "/habits", label: "습관", value: `${habits.filter((item) => item.completedToday).length}/${habits.length}` },
    { href: "/planner", label: "오늘 일정", value: String(todayEventCount) },
  ];
  return <section className="dashboard-overview" aria-label="하루 요약"><div className="daily-stats">{stats.map((item) => <Link key={item.label} href={item.href} className="daily-stat"><strong>{item.label}</strong><span>{item.value}</span></Link>)}</div></section>;
}
