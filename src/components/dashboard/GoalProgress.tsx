import Link from "next/link";
import { FillShapes } from "@/components/common/FillShape";
import { daysLeftLabel, type Step } from "@/lib/goals";
import type { Goal } from "@/lib/types";

/** Each goal with the days left and the one step to do next. */
export function GoalProgress({ goals, steps, today }: { goals: Goal[]; steps: Step[]; today: string }) {
  return <section className="card card-pad goals-card">
    <div className="card-header"><h2 className="card-title">목표</h2><Link href="/goals" className="link-more">관리 →</Link></div>
    <div className="goal-list">{goals.map((goal) => {
      const own = steps.filter((step) => step.goalId === goal.id);
      const done = own.filter((step) => step.status === "done").length;
      const next = own.find((step) => step.status !== "done");
      return <Link href="/goals" className="goal-row" key={goal.id}>
        <span className="goal-row-head"><strong>{goal.title}</strong><small>{daysLeftLabel(goal.targetDate, today)}</small></span>
        {own.length > 0 && <FillShapes done={done} total={own.length} />}
        <span className="goal-next">{next ? <>다음 단계 <b>{next.title}</b></> : own.length ? "모든 단계를 마쳤어요" : "첫 단계를 적어보세요"}</span>
      </Link>;
    })}</div>
    {goals.length === 0 && <div className="empty-state"><Link href="/goals">이루고 싶은 목표를 정해보세요 →</Link></div>}
  </section>;
}
