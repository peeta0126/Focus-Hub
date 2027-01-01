import { GoalManager } from "@/components/goals/GoalManager";
import { PageHeading } from "@/components/layout/PageHeading";
import "../dashboard.css";
import "../collection.css";

export default function GoalsPage() {
  return <main className="page-wrap"><PageHeading title="목표">작은 단계로 나눠 하나씩 해보세요. 단계는 할 일과 캘린더에도 나와요.</PageHeading><GoalManager /></main>;
}
