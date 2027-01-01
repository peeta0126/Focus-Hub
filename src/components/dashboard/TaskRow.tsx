"use client";

import { PRIORITY_LABEL } from "@/lib/tasks";
import type { Task } from "@/lib/types";

export interface TaskActions {
  onToggle: (task: Task) => void;
  onOpen: (task: Task) => void;
  onDelete: (task: Task) => void;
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

export function TaskRow({ task, today, label = task.title, color, onToggle, onOpen, onDelete }: TaskActions & { task: Task; today: string; label?: string; /** Highlighter color of the category, where the list is not split by category. */ color?: string }) {
  const done = task.status === "done";
  return <div className={`task-row ${done ? "done" : ""}`}>
    <button type="button" className="task-check" aria-pressed={done} aria-label={`${task.title} 완료 처리`} onClick={() => onToggle(task)}>{done ? "✓" : ""}</button>
    <button type="button" className="task-main" onClick={() => onOpen(task)}><strong>{color ? <span className="highlighted" data-hl={color}>{label}</span> : label}</strong><span className="task-meta">{task.seriesId && <span className="task-repeat">반복 · </span>}<span className="task-category">{task.category} · </span><span className={!done && task.dueDate && task.dueDate < today ? "overdue" : undefined}>{dueLabel(task, today)}</span></span></button>
    <span className={`priority ${task.priority}`}>{PRIORITY_LABEL[task.priority]}</span>
    <div className="task-row-actions">
      <button type="button" className="row-icon" aria-label={`${task.title} 수정`} title="수정" onClick={() => onOpen(task)}>✎</button>
      <button type="button" className="row-icon danger" aria-label={`${task.title} 삭제`} title="삭제" onClick={() => onDelete(task)}>×</button>
    </div>
  </div>;
}
