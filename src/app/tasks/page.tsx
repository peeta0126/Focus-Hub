import { PageHeading } from "@/components/layout/PageHeading";
import { TaskManager } from "@/components/tasks/TaskManager";
import "../dashboard.css";
import "../collection.css";

export default function TasksPage() {
  return <main className="page-wrap"><PageHeading title="할 일">날짜와 상관없이 적어 둔 일을 모두 모았어요.</PageHeading><TaskManager /></main>;
}
