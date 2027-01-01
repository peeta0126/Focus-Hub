"use client";

import { useEffect, useMemo, useState } from "react";
import { LoadingSkeleton } from "@/components/common/LoadingSkeleton";
import { SeriesDeleteDialog, type SaveOptions, type SeriesScope } from "@/components/common/RepeatFields";
import { Toast, type ToastTone } from "@/components/common/Toast";
import { TaskDialog, type TaskDraft } from "@/components/dashboard/TaskDialog";
import { TaskRow } from "@/components/dashboard/TaskRow";
import { getLocalDateString } from "@/lib/date";
import { getSession } from "@/lib/session";
import { collapseSeries, deleteTask, deleteTaskSeries, mapTaskRow, PRIORITY_ORDER, saveTaskDraft, setTaskStatus, type TaskRow as TaskRecord } from "@/lib/tasks";
import type { Task } from "@/lib/types";
import { usePreferences } from "@/lib/usePreferences";
import { createUuid } from "@/lib/uuid";

const FILTERS = [["all", "안 한 일"], ["today", "오늘"], ["upcoming", "예정"], ["done", "완료"]] as const;
const inDueOrder = (a: Task, b: Task) => `${a.dueDate}${a.dueTime ?? ""}`.localeCompare(`${b.dueDate}${b.dueTime ?? ""}`);

export function TaskManager() {
  const today = getLocalDateString();
  const { colorOf } = usePreferences();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<Task[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [sort, setSort] = useState("due");
  const [editor, setEditor] = useState<{ task: Task | null } | null>(null);
  const [seriesDelete, setSeriesDelete] = useState<Task | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: ToastTone } | null>(null);
  const [error, setError] = useState("");
  const notify = (message: string, tone: ToastTone = "success") => setToast({ message, tone });

  useEffect(() => {
    void (async () => {
      const session = await getSession();
      if ("error" in session) { setError(session.error); setLoading(false); return; }
      const { data, error: queryError } = await session.supabase.from("tasks").select("*").eq("user_id", session.userId).order("due_date");
      if (queryError) { console.error("Failed to load tasks", queryError); setError("할 일을 불러오지 못했습니다."); }
      else setItems((data as TaskRecord[]).map(mapTaskRow));
      setLoading(false);
    })();
  }, []);

  const visible = useMemo(() => {
    const open = [...items].sort(inDueOrder).filter((task) => task.status !== "done");
    const shown = filter === "done" ? items.filter((task) => task.status === "done")
      : filter === "today" ? open.filter((task) => task.dueDate === today)
        : collapseSeries(filter === "upcoming" ? open.filter((task) => task.dueDate > today) : open, today);
    return shown
      .filter((task) => task.title.toLowerCase().includes(query.trim().toLowerCase()))
      .sort((a, b) => sort === "priority" ? PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] : filter === "done" ? inDueOrder(b, a) : inDueOrder(a, b));
  }, [filter, items, query, sort, today]);

  /** The status is not asked for: the checkbox sets it, and an edit keeps it. */
  const save = async (draft: TaskDraft, options: SaveOptions) => {
    const editing = editor?.task ?? null;
    const task: Task = { ...(editing ?? { id: createUuid(), status: "todo" as const }), ...draft, dueTime: draft.dueTime || undefined };
    const session = await getSession();
    if ("error" in session) return session.error;
    const result = await saveTaskDraft(session.supabase, session.userId, editing, task, options);
    if (!result.taskSaved) return result.error;
    const saved = new Map(result.tasks.map((item) => [item.id, item]));
    setItems((current) => [...current.filter((item) => !saved.has(item.id)), ...result.tasks]);
    // Saved, but not in the calendar yet: stay open so that saving again retries the same task.
    if (result.error) { setEditor({ task: saved.get(task.id) ?? task }); return result.error; }
    notify(editing ? "할 일을 수정했어요." : "할 일을 추가했어요.");
    setEditor(null);
    return null;
  };

  const remove = async (task: Task, scope?: SeriesScope) => {
    if (task.seriesId && !scope) { setEditor(null); setSeriesDelete(task); return; }
    if (!scope && !window.confirm(`“${task.title}” 할 일을 삭제할까요?`)) return;
    const previous = items;
    setEditor(null);
    setItems((current) => current.filter((item) => item.id !== task.id && !(scope === "later" && item.seriesId === task.seriesId && item.dueDate >= task.dueDate)));
    const session = await getSession();
    const problem = "error" in session ? session.error : scope === "later" ? await deleteTaskSeries(session.supabase, session.userId, task) : await deleteTask(session.supabase, session.userId, task.id);
    if (problem) { setItems(previous); notify(problem, "error"); return; }
    notify("할 일을 삭제했어요.");
  };

  const toggle = async (task: Task) => {
    const apply = (status: Task["status"]) => setItems((current) => current.map((item) => item.id === task.id ? { ...item, status } : item));
    const next = task.status === "done" ? "todo" : "done";
    apply(next);
    const session = await getSession();
    const problem = "error" in session ? session.error : await setTaskStatus(session.supabase, session.userId, task.id, next);
    if (problem) { apply(task.status); notify(problem, "error"); }
  };

  const editing = editor?.task ?? null;
  return <div className="plain-sections">
    {error && <p className="field-error" role="alert">{error}</p>}
    <section className="card card-pad task-board">
      <div className="task-board-head">
        <div className="filter-tabs" role="group" aria-label="할 일 필터">{FILTERS.map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{label}</button>)}</div>
        <button type="button" className="button primary" onClick={() => setEditor({ task: null })}>＋ 새 할 일</button>
      </div>
      <div className="toolbar">
        <div className="search-wrap"><input className="input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="할 일 검색" aria-label="할 일 검색" /></div>
        <select className="input select-compact" value={sort} onChange={(event) => setSort(event.target.value)} aria-label="정렬"><option value="due">날짜순</option><option value="priority">우선순위순</option></select>
      </div>
      <div className="task-list">{visible.map((task) => <TaskRow key={task.id} task={task} today={today} color={colorOf(task.category)} onToggle={toggle} onOpen={() => setEditor({ task })} onDelete={(item) => void remove(item)} />)}</div>
      {loading ? <LoadingSkeleton label="할 일을 불러오는 중" /> : visible.length === 0 && <div className="empty-state"><div>{query ? "찾는 할 일이 없어요." : filter === "done" ? "아직 끝낸 일이 없어요." : "남은 할 일이 없어요."}</div></div>}
    </section>
    {editor && <TaskDialog key={editing?.id ?? "new"} task={editing} defaultDate={today} onClose={() => setEditor(null)} onSave={save} onDelete={editing ? () => void remove(editing) : undefined} />}
    {seriesDelete && <SeriesDeleteDialog title={seriesDelete.title} onClose={() => setSeriesDelete(null)} onDelete={async (scope) => { await remove(seriesDelete, scope); setSeriesDelete(null); }} />}
    {toast && <Toast message={toast.message} tone={toast.tone} onDone={() => setToast(null)} />}
  </div>;
}
