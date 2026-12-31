"use client";

import { useEffect, useMemo, useState } from "react";
import { LoadingSkeleton } from "@/components/common/LoadingSkeleton";
import { Toast } from "@/components/common/Toast";
import { TaskDialog, type TaskDraft } from "@/components/dashboard/TaskDialog";
import { getLocalDateString } from "@/lib/date";
import { createClient } from "@/lib/supabase/client";
import { saveTask } from "@/lib/tasks";
import { usePreferences } from "@/lib/usePreferences";
import type { Task } from "@/lib/types";
import { createUuid } from "@/lib/uuid";

const statusLabel = { todo: "할 일", in_progress: "진행 중", done: "완료" };
const priorityLabel = { low: "낮음", medium: "보통", high: "높음" };
export function TaskManager({ initialOpen = false }: { initialOpen?: boolean }) {
  const { colorOf } = usePreferences();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<Task[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | "today" | "upcoming" | "done">("all");
  const [sort, setSort] = useState("due");
  const [editing, setEditing] = useState<Task | null>(null);
  const [open, setOpen] = useState(initialOpen);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const supabase = createClient();
    if (!supabase) { console.error("Supabase is not configured"); queueMicrotask(() => { setLoading(false); setError("데이터베이스 연결 설정을 확인해주세요."); }); return; }
    supabase.auth.getUser().then(async ({ data: { user }, error: authError }) => {
      if (authError || !user) { setLoading(false); setError("로그인 정보를 확인하지 못했습니다."); return; }
      const tasksResult = await supabase.from("tasks").select("*").eq("user_id", user.id).order("due_date");
      if (tasksResult.error) { console.error("Failed to load tasks", tasksResult.error); setLoading(false); setError("할 일을 불러오지 못했습니다."); return; }
      setLoading(false);
      setItems((tasksResult.data ?? []).map((row) => ({
        id: row.id,
        title: row.title,
        description: row.description,
        status: row.status,
        priority: row.priority,
        category: row.category,
        dueDate: row.due_date ?? "",
        dueTime: row.due_time ?? undefined,
      })) as Task[]);
      setError("");
    });
  }, []);

  const visible = useMemo(
    () => {
      const today = getLocalDateString();
      return items
      .filter((task) => {
        const matchesFilter = status === "all"
          ? task.status !== "done"
          : status === "today"
            ? task.status !== "done" && task.dueDate === today
            : status === "upcoming"
              ? task.status !== "done" && task.dueDate > today
              : task.status === "done";
        return matchesFilter && task.title.toLowerCase().includes(query.toLowerCase());
      })
      .sort((a, b) => sort === "priority"
        ? ({ high: 0, medium: 1, low: 2 }[a.priority] - { high: 0, medium: 1, low: 2 }[b.priority])
        : `${a.dueDate}${a.dueTime}`.localeCompare(`${b.dueDate}${b.dueTime}`));
    },
    [items, query, sort, status],
  );

  const close = () => { setOpen(false); setEditing(null); };

  /** The status is not asked for: the checkbox sets it, and an edit keeps it. */
  const save = async (draft: TaskDraft) => {
    const task: Task = { ...(editing ?? { id: createUuid(), status: "todo" as const }), ...draft, dueTime: draft.dueTime || undefined };
    const supabase = createClient();
    if (!supabase) return "데이터베이스 연결 설정을 확인해주세요.";
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return "로그인 정보를 확인하지 못했습니다.";
    const result = await saveTask(supabase, user.id, task, !editing);
    if (!result.taskSaved) return result.error;
    setItems((current) => current.some((item) => item.id === task.id) ? current.map((item) => item.id === task.id ? task : item) : [task, ...current]);
    // Saved, but not in the calendar yet: stay open so that saving again retries the same task.
    if (result.error) { setEditing(task); return result.error; }
    setError("");
    setToast(editing ? "할 일을 수정했습니다." : "새 할 일을 추가했습니다.");
    close();
    return null;
  };

  const remove = async (task: Task) => {
    if (!window.confirm(`“${task.title}”을 삭제할까요?`)) return;
    const previousItems = items;
    setItems((current) => current.filter((item) => item.id !== task.id));
    const supabase = createClient();
    if (!supabase) { setItems(previousItems); setError("데이터베이스 연결 설정을 확인해주세요."); return; }
    const { data: { user } } = await supabase.auth.getUser();
    const result = user
      ? await supabase.from("tasks").delete().eq("id", task.id).eq("user_id", user.id)
      : { error: new Error("Not authenticated") };
    if (result.error) {
      console.error("Failed to delete task", result.error);
      setItems(previousItems);
      setError("할 일을 삭제하지 못했습니다.");
      return;
    }
    setError("");
    setToast("할 일을 삭제했습니다.");
  };

  const toggle = async (task: Task) => {
    const next = task.status === "done" ? "todo" : "done";
    setItems((current) => current.map((item) => item.id === task.id ? { ...item, status: next } : item));
    const supabase = createClient();
    if (!supabase) {
      setItems((current) => current.map((item) => item.id === task.id ? task : item));
      setError("데이터베이스 연결 설정을 확인해주세요.");
      return;
    }
    const { data: { user } } = await supabase.auth.getUser();
    const result = user
      ? await supabase.from("tasks").update({ status: next }).eq("id", task.id).eq("user_id", user.id)
      : { error: new Error("Not authenticated") };
    if (result.error) {
      console.error("Failed to update task status", result.error);
      setItems((current) => current.map((item) => item.id === task.id ? task : item));
      setError("완료 상태를 저장하지 못했습니다.");
      return;
    }
    setError("");
  };

  return <>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="mobile-task-filters" role="tablist" aria-label="할 일 필터">{([['all', '전체'], ['today', '오늘'], ['upcoming', '예정'], ['done', '완료']] as const).map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={status === value} className={status === value ? "active" : ""} onClick={() => setStatus(value)}>{label}</button>)}</div>
    <div className="toolbar">
      <div className="search-wrap"><input className="input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="할 일 검색" aria-label="할 일 검색" /></div>
      <select className="input select-compact desktop-status-filter" value={status} onChange={(event) => setStatus(event.target.value as typeof status)} aria-label="상태 필터"><option value="all">미완료</option><option value="today">오늘</option><option value="upcoming">예정</option><option value="done">완료</option></select>
      <select className="input select-compact" value={sort} onChange={(event) => setSort(event.target.value)} aria-label="정렬"><option value="due">마감순</option><option value="priority">우선순위순</option></select>
    </div>
    <section className="card content-card"><div className="data-list">
      {visible.map((task) => <article className={`data-row task-data-row ${task.status === "done" ? "is-done" : ""}`} key={task.id}><button className="task-check" onClick={() => toggle(task)} aria-pressed={task.status === "done"} aria-label={`${task.title} 완료 상태 변경`}>{task.status === "done" ? "✓" : ""}</button><div className="data-main"><strong><span className="highlighted" data-hl={colorOf(task.category)}>{task.title}</span></strong><p><span aria-hidden="true">◷</span> {task.dueDate} {task.dueTime || "시간 미정"}</p></div><span className={`priority ${task.priority}`}>{priorityLabel[task.priority]}</span><span className="status-pill">{statusLabel[task.status]}</span><div className="row-actions"><button className="row-action" onClick={() => { setEditing(task); setOpen(true); }} aria-label={`${task.title} 수정`}>✎</button><button className="row-action danger" onClick={() => remove(task)} aria-label={`${task.title} 삭제`}>×</button></div></article>)}
      {loading ? <LoadingSkeleton label="할 일을 불러오는 중" /> : visible.length === 0 && <div className="empty-state"><div><span>☾</span>조건에 맞는 할 일이 없어요.</div></div>}
    </div></section>
    <button type="button" className="mobile-add-task" onClick={() => { setEditing(null); setOpen(true); }}>＋ <span>새 할 일 추가</span></button>
    {open && <TaskDialog task={editing} defaultDate={getLocalDateString()} onClose={close} onSave={save} />}
    {toast && <Toast message={toast} onDone={() => setToast("")} />}
  </>;
}
