import { GoalManager } from "@/components/goals/GoalManager";
import "../dashboard.css";
import "../collection.css";

export default function GoalsPage() {
  return <main className="page-wrap"><div className="page-heading"><div><h1>목표</h1><p>목표를 작은 단계로 나누고 하나씩 해보세요. 단계는 할 일과 캘린더에도 나와요.</p></div></div><GoalManager /></main>;
}
