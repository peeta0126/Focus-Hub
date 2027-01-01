import { DashboardPlanning } from "@/components/dashboard/DashboardPlanning";
import { GoalProgress } from "@/components/dashboard/GoalProgress";
import { RecentNotes } from "@/components/dashboard/RecentNotes";
import { TodayHabits } from "@/components/dashboard/TodayHabits";
import { WeatherInline } from "@/components/dashboard/WeatherCard";
import { MobileDashboardOverview, TASK_PREVIEW_LIMIT } from "@/components/dashboard/MobileDashboardOverview";
import { eventCoversDate, fetchEventsOverlapping } from "@/lib/events";
import { byTargetDate, fetchSteps, mapGoal, type Step } from "@/lib/goals";
import { summarizeDay } from "@/lib/daySummary";
import { collapseSeries, mapTaskRow } from "@/lib/tasks";
import { StartCard } from "@/components/dashboard/StartCard";
import Link from "next/link";
import { Suspense } from "react";

import { addDaysToDateString, DEFAULT_TIME_ZONE, formatKoreanDateLabel, getLocalDateString, getWeekDateStrings } from "@/lib/date";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import type { CalendarEvent, Goal, Habit, Note, Task } from "@/lib/types";
import { redirect } from "next/navigation";
import "./dashboard.css";

/** How far ahead, and how many, events are listed under today. */
const UPCOMING_DAYS = 30;
const UPCOMING_LIMIT = 2;
/** Rows read for the list of unfinished tasks; a repeating task has many, but is listed once. */
const OPEN_TASK_ROWS = 300;

async function measureHomeStep<T>(label: string, operation: () => PromiseLike<T>): Promise<T> {
  const startedAt = performance.now();
  try {
    return await operation();
  } finally {
    console.info(`[home-performance] ${label}: ${(performance.now() - startedAt).toFixed(1)} ms`);
  }
}

export default async function DashboardPage() {
  // eslint-disable-next-line react-hooks/purity -- Temporary server-side performance instrumentation.
  const pageStartedAt = performance.now();
  let dashboard: { tasks: Task[]; calendarTasks: Task[]; goals: Goal[]; steps: Step[]; habits: Habit[]; notes: Note[]; events: CalendarEvent[] } = { tasks: [], calendarTasks: [], goals: [], steps: [], habits: [], notes: [], events: [] };
  let timeZone = DEFAULT_TIME_ZONE;
  let weatherLocation = "";
  const supabase = await measureHomeStep("create-client", () => createClient());

  if (supabase) {
    const { user, error: authError } = await measureHomeStep("auth", () => getSignedInUser(supabase));
    if (!user) {
      if (authError && authError.name !== "AuthSessionMissingError") {
        console.error("Failed to read dashboard user", authError);
      }
      redirect("/login");
    }
    if (authError) console.error("Failed to read dashboard user", authError);
    if (user) {
    const settingsResult = await measureHomeStep("settings", () => supabase.from("settings").select("timezone,weather_location").eq("user_id", user.id).maybeSingle());
    if (settingsResult.error) console.error("Failed to load dashboard settings", settingsResult.error);
    timeZone = settingsResult.data?.timezone || DEFAULT_TIME_ZONE;
    weatherLocation = settingsResult.data?.weather_location?.trim() ?? "";
    const today = getLocalDateString(timeZone);
    const week = getWeekDateStrings(today);
    const [tasksResult, calendarTasksResult, goalsResult, stepsResult, habitsResult, recordsResult, notesResult, eventsResult] = await Promise.all([
      measureHomeStep("tasks", () => supabase.from("tasks").select("*").eq("user_id", user.id).neq("status", "done").order("due_date").order("due_time", { nullsFirst: false }).limit(OPEN_TASK_ROWS)),
      measureHomeStep("calendar-tasks", () => supabase.from("tasks").select("*").eq("user_id", user.id).gte("due_date", week[0]).lte("due_date", week[6]).order("due_date").order("due_time", { nullsFirst: false })),
      measureHomeStep("goals", () => supabase.from("goals").select("*").eq("user_id", user.id).eq("status", "active").order("target_date").limit(5)),
      measureHomeStep("steps", () => fetchSteps(supabase, user.id)),
      measureHomeStep("habits", () => supabase.from("habits").select("*").eq("user_id", user.id).eq("active", true).limit(6)),
      measureHomeStep("habit-records", () => supabase.from("habit_records").select("habit_id,completed").eq("user_id", user.id).eq("date", today)),
      measureHomeStep("notes", () => supabase.from("notes").select("*").eq("user_id", user.id).order("updated_at", { ascending: false }).limit(5)),
      measureHomeStep("planner", () => fetchEventsOverlapping(supabase, user.id, week[0], addDaysToDateString(today, UPCOMING_DAYS))),
    ]);
    for (const [name, result] of Object.entries({ tasksResult, calendarTasksResult, goalsResult, habitsResult, recordsResult, notesResult, eventsResult })) {
      if (result.error) console.error(`Failed to load dashboard ${name}`, result.error);
    }
    if (stepsResult.error && !stepsResult.missing) console.error("Failed to load dashboard steps", stepsResult.error);
    const completed = new Set((recordsResult.data ?? []).filter((row) => row.completed).map((row) => row.habit_id));
    dashboard = {
      tasks: collapseSeries((tasksResult.data ?? []).map(mapTaskRow), today).slice(0, TASK_PREVIEW_LIMIT),
      calendarTasks: (calendarTasksResult.data ?? []).map(mapTaskRow),
      goals: (goalsResult.data ?? []).map(mapGoal).sort(byTargetDate),
      steps: stepsResult.steps,
      habits: (habitsResult.data ?? []).map((row): Habit => ({ id: row.id, title: row.title, icon: row.icon ?? "✓", frequency: row.frequency as Habit["frequency"], targetCount: row.target_count, active: row.active, completedToday: completed.has(row.id) })),
      notes: (notesResult.data ?? []).map((row): Note => ({ id: row.id, title: row.title, content: row.content, tags: row.tags ?? [], category: row.category, updatedAt: new Date(row.updated_at).toLocaleDateString("ko-KR", { timeZone }) })),
      events: eventsResult.events,
    };
    }
  }

  // eslint-disable-next-line react-hooks/purity -- Temporary server-side performance instrumentation.
  console.info(`[home-performance] page-data-total: ${(performance.now() - pageStartedAt).toFixed(1)} ms`);

  const todayDate = getLocalDateString(timeZone);
  const todayEvents = dashboard.events.filter((event) => eventCoversDate(event, todayDate));
  const weekEnd = getWeekDateStrings(todayDate)[6];
  const weekEvents = dashboard.events.filter((event) => event.date <= weekEnd);
  const upcoming = dashboard.events.filter((event) => event.date > todayDate && !event.sourceTaskId).slice(0, UPCOMING_LIMIT);
  const summary = summarizeDay(todayEvents.filter((event) => !event.sourceTaskId), dashboard.tasks.length, dashboard.tasks.length >= TASK_PREVIEW_LIMIT);

  // Only looks at what is loaded anyway, so an account with nothing but old finished tasks also sees the examples.
  const wrote = Boolean(dashboard.tasks.length || dashboard.calendarTasks.length || dashboard.events.length || dashboard.goals.length);

  return <main className="page-wrap dashboard-page">
    <div className="dashboard-intro">
      <div className="intro-copy">
        <h1>{formatKoreanDateLabel(todayDate)}</h1>
        <p className="intro-summary">{summary.map((sentence) => <span key={sentence}>{sentence}</span>)}</p>
        <p className="intro-meta">{weatherLocation ? <Suspense fallback={null}><WeatherInline location={weatherLocation} /></Suspense> : <Link href="/settings#location">날씨 볼 지역 정하기</Link>}</p>
      </div>
      <Link className="intro-account" href="/settings" aria-label="내 계정과 설정" />
    </div>
    <MobileDashboardOverview tasks={dashboard.tasks} todayTasks={dashboard.calendarTasks.filter((task) => task.dueDate === todayDate)} habits={dashboard.habits} todayEventCount={todayEvents.length} />
    <div className="dashboard-grid">
      <DashboardPlanning initialTasks={dashboard.tasks} moreTasks={dashboard.tasks.length >= TASK_PREVIEW_LIMIT} events={weekEvents} upcoming={upcoming} calendarTasks={dashboard.calendarTasks} timeZone={timeZone} firstTime={!wrote}>
        <StartCard wrote={wrote} hasHabit={dashboard.habits.length > 0} />
        <TodayHabits initial={dashboard.habits} timeZone={timeZone} /><GoalProgress goals={dashboard.goals} steps={dashboard.steps} today={todayDate} />
      </DashboardPlanning>
      <div className="dashboard-row dashboard-row-summary">
        <RecentNotes notes={dashboard.notes} />
      </div>
    </div>
  </main>;
}
