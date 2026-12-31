"use client";

import { useMemo, useState, type FormEvent } from "react";
import { TASK_CATEGORIES } from "@/lib/taskCategories";
import { splitTaskGroup } from "@/lib/organize";
import { PRIORITY_LABEL, PRIORITY_ORDER } from "@/lib/tasks";
import type { Task } from "@/lib/types";

const filters = ["전체", ...TASK_CATEGORIES];
/** Ungrouped tasks shown before "더 보기". */
const LOOSE_LIMIT = 8;

interface TodayTasksProps {
  tasks: Task[];
  today: string;
  onToggle: (task: Task) => void;
  /** Resolves to true when the task was saved, so the input can be cleared. */
  onQuickAdd: (title: string) => Promise<boolean>;
  onOpen: (task: Task) => void;
  onDelete: (task: Task) => void;
  onCreate: () => void;
}

/** "오늘 18:00", "1월 4일까지" or "완료". */
function dueLabel(task: Task, today: string) {
  if (task.status === "done") return "완료";
  if (!task.dueDate) return "";
  const time = task.dueTime ? ` ${task.dueTime.slice(0, 5)}` : "";
  if (task.dueDate === today) return `오늘${time}`;
  const year = task.dueDate.slice(0, 4) === today.slice(0, 4) || Math.abs(Date.parse(task.dueDate) - Date.parse(today)) < 180 * 86_400_000 ? "" : `${task.dueDate.slice(0, 4)}년 `;
  return `${year}${Number(task.dueDate.slice(5, 7))}월 ${Number(task.dueDate.slice(8))}일${time}까지`;
}

export function TodayTasks({ tasks, today, onToggle, onQuickAdd, onOpen, onDelete, onCreate }: TodayTasksProps) {
  const [filter, setFilter] = useState("전체");
  const [title, setTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const visible = useMemo(
    () => (filter === "전체" ? tasks : tasks.filter((task) => task.category === filter)).slice().sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]),
    [filter, tasks],
  );
  const remaining = tasks.filter((task) => task.status !== "done").length;
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set());
  const [showAll, setShowAll] = useState(false);
  /** Tasks saved under a heading ("별빛타로 · …") fold into one section each; the rest stay a flat list. */
  const { loose, groups } = useMemo(() => {
    const loose: Task[] = [];
    const byGroup = new Map<string, Task[]>();
    for (const task of visible) {
      const { group } = splitTaskGroup(task.title);
      if (!group) { loose.push(task); continue; }
      byGroup.set(group, [...(byGroup.get(group) ?? []), task]);
    }
    return { loose, groups: [...byGroup.entries()] };
  }, [visible]);
  const shownLoose = showAll ? loose : loose.slice(0, LOOSE_LIMIT);
  const toggleGroup = (group: string) => setOpenGroups((current) => {
    const next = new Set(current);
    if (next.has(group)) next.delete(group); else next.add(group);
    return next;
  });

  const row = (task: Task, label = task.title) => <div key={task.id} className={`task-row ${task.status === "done" ? "done" : ""}`}>
    <button type="button" className="task-check" aria-pressed={task.status === "done"} aria-label={`${task.title} 완료 처리`} onClick={() => onToggle(task)}>{task.status === "done" ? "✓" : ""}</button>
    <button type="button" className="task-main" onClick={() => onOpen(task)}><strong>{label}</strong><span className="task-meta"><span className="task-category">{task.category} · </span><span className={task.status !== "done" && task.dueDate && task.dueDate < today ? "overdue" : undefined}>{dueLabel(task, today)}</span></span></button>
    <span className={`priority ${task.priority}`}>{PRIORITY_LABEL[task.priority]}</span>
    <div className="task-row-actions">
      <button type="button" className="row-icon" aria-label={`${task.title} 수정`} title="수정" onClick={() => onOpen(task)}>✎</button>
      <button type="button" className="row-icon danger" aria-label={`${task.title} 삭제`} title="삭제" onClick={() => onDelete(task)}>×</button>
    </div>
  </div>;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = title.trim();
    if (!value || adding) return;
    setAdding(true);
    const saved = await onQuickAdd(value);
    setAdding(false);
    if (saved) setTitle("");
  };

  return <section className="card card-pad tasks-card">
    <div className="card-header">
      <div><h2 className="card-title">할 일</h2><span className="card-meta">미완료 {remaining}개</span></div>
      <button type="button" className="card-action" onClick={onCreate}>+ 자세히 추가</button>
    </div>
    <form className="task-quick-add" onSubmit={submit}>
      <input className="input" value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} placeholder="할 일 입력" aria-label="새 할 일 제목" />
      <button type="submit" className="button primary" disabled={!title.trim() || adding}>추가</button>
    </form>
    <div className="filter-tabs" role="group" aria-label="할 일 카테고리">{filters.map((item) => <button key={item} type="button" className={filter === item ? "active" : ""} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>)}</div>
    <div className="task-list">
      {shownLoose.map((task) => row(task))}
      {loose.length > LOOSE_LIMIT && <button type="button" className="task-more" onClick={() => setShowAll((value) => !value)}>{showAll ? "접기" : `할 일 ${loose.length - LOOSE_LIMIT}개 더 보기`}</button>}
      {groups.map(([group, items]) => {
        const open = openGroups.has(group);
        const left = items.filter((task) => task.status !== "done").length;
        return <div key={group} className={`task-group${open ? " open" : ""}`}>
          <button type="button" className="task-group-head" aria-expanded={open} onClick={() => toggleGroup(group)}>
            <span className="task-group-caret" aria-hidden="true">{open ? "▾" : "▸"}</span>
            <strong>{group}</strong>
            <span className="task-group-count">{left}개 남음{left !== items.length ? ` · ${items.length}개 중` : ""}</span>
          </button>
          {open && <div className="task-group-items">{items.map((task) => row(task, splitTaskGroup(task.title).name))}</div>}
        </div>;
      })}
    </div>
    {visible.length === 0 && <div className="empty-state"><div>지금 처리할 할 일이 없어요.<br />위 입력창에 바로 적어보세요.</div></div>}
  </section>;
}
