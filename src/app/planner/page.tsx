import { DashboardPlanning } from "@/components/dashboard/DashboardPlanning";
import { PageHeading } from "@/components/layout/PageHeading";
import { DEFAULT_TIME_ZONE } from "@/lib/date";
import "../dashboard.css";
import "../collection.css";

/** The same calendar and day list as on the home page, opened on the month. */
export default function PlannerPage() {
  return <main className="page-wrap planner-page">
    <PageHeading title="캘린더">날짜를 누르면 그날 일정과 할 일이 나와요.</PageHeading>
    <div className="dashboard-grid"><DashboardPlanning page="calendar" initialTasks={[]} moreTasks={false} events={[]} upcoming={[]} calendarTasks={[]} timeZone={DEFAULT_TIME_ZONE} /></div>
  </main>;
}
