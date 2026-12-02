"use client";

import { useMemo, useState, type FormEvent } from "react";
import { TASK_CATEGORIES } from "@/lib/taskCategories";
import { PRIORITY_LABEL, PRIORITY_ORDER } from "@/lib/tasks";
import type { Task } from "@/lib/types";

const filters = ["전체", ...TASK_CATEGORIES];

interface TodayTasksProps {
  tasks: Task[];
  onToggle: (task: Task) => void;
  /** Resolves to true when the task was saved, so the input can be cleared. */
  onQuickAdd: (title: string) => Promise<boolean>;
  onOpen: (task: Task) => void;
  onDelete: (task: Task) => void;
  onCreate: () => void;
}

function taskMeta(task: Task) {
  const time = task.dueTime ? ` ${task.dueTime.slice(0, 5)}` : "";
  return `${task.category} · ${task.dueDate}${time}`;
}

export function TodayTasks({ tasks, onToggle, onQuickAdd, onOpen, onDelete, onCreate }: TodayTasksProps) {
  const [filter, setFilter] = useState("전체");
  const [title, setTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const visible = useMemo(
    () => (filter === "전체" ? tasks : tasks.filter((task) => task.category === filter)).slice().sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]),
    [filter, tasks],
  );
  const remaining = tasks.filter((task) => task.status !== "done").length;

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
      <input className="input" value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} placeholder="할 일을 입력하고 Enter" aria-label="새 할 일 제목" />
      <button type="submit" className="button primary" disabled={!title.trim() || adding}>추가</button>
    </form>
    <div className="filter-tabs" role="group" aria-label="할 일 카테고리">{filters.map((item) => <button key={item} type="button" className={filter === item ? "active" : ""} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>)}</div>
    <div className="task-list">
      {visible.map((task) => <div key={task.id} className={`task-row ${task.status === "done" ? "done" : ""}`}>
        <button type="button" className="task-check" aria-pressed={task.status === "done"} aria-label={`${task.title} 완료 처리`} onClick={() => onToggle(task)}>{task.status === "done" ? "✓" : ""}</button>
        <button type="button" className="task-main" onClick={() => onOpen(task)}><strong>{task.title}</strong><span>{taskMeta(task)}</span></button>
        <span className={`priority ${task.priority}`}>{PRIORITY_LABEL[task.priority]}</span>
        <div className="task-row-actions">
          <button type="button" className="row-icon" aria-label={`${task.title} 수정`} title="수정" onClick={() => onOpen(task)}>✎</button>
          <button type="button" className="row-icon danger" aria-label={`${task.title} 삭제`} title="삭제" onClick={() => onDelete(task)}>×</button>
        </div>
      </div>)}
    </div>
    {visible.length === 0 && <div className="empty-state"><div>지금 처리할 할 일이 없어요.<br />위 입력창에 바로 적어보세요.</div></div>}
  </section>;
}
