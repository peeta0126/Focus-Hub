"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { categoryChoices } from "@/lib/preferences";
import { usePreferences } from "@/lib/usePreferences";
import { Icon } from "@/components/common/Icon";
import { splitTaskGroup } from "@/lib/organize";
import { PRIORITY_ORDER } from "@/lib/tasks";
import type { Task } from "@/lib/types";
import { TaskRow, type TaskActions } from "./TaskRow";

/** Ungrouped tasks shown before "더 보기". */
const LOOSE_LIMIT = 8;

interface OpenTasksProps extends TaskActions {
  tasks: Task[];
  today: string;
  /** The list was cut off at the dashboard's limit. */
  more: boolean;
  onCreate: () => void;
  onEditCategories: () => void;
}

/** Everything written down but not done yet, whatever its date. The oldest comes first. */
export function OpenTasks({ tasks, today, more, onCreate, onEditCategories, ...actions }: OpenTasksProps) {
  const { categories, colorOf } = usePreferences();
  const [chosen, setFilter] = useState("전체");
  // Categories that only old tasks still use can be filtered too.
  const filters = ["전체", ...new Set([...categoryChoices(categories), ...tasks.map((task) => task.category)])];
  const filter = filters.includes(chosen) ? chosen : "전체";
  const visible = useMemo(
    () => (filter === "전체" ? tasks : tasks.filter((task) => task.category === filter)).slice().sort((a, b) => a.dueDate.localeCompare(b.dueDate) || PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]),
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

  const row = (task: Task, label?: string) => <TaskRow key={task.id} task={task} today={today} label={label} {...actions} />;

  return <section className="card card-pad open-tasks">
    <div className="card-header">
      <div><h2 className="card-title">아직 안 한 일</h2><span className="card-meta">{remaining}개{more ? " 넘게" : ""} 남음</span></div>
      <button type="button" className="card-action" onClick={onCreate}>+ 자세히 추가</button>
    </div>
    <div className="filter-tabs" role="group" aria-label="할 일 카테고리">{filters.map((item) => <button key={item} type="button" className={filter === item ? "active" : ""} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item !== "전체" && <i className="category-dot" data-hl={colorOf(item)} aria-hidden="true" />}{item}</button>)}<button type="button" className="filter-edit" onClick={onEditCategories} aria-label="카테고리 편집" title="카테고리 편집"><Icon name="edit" /></button></div>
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
    {visible.length === 0 && <div className="empty-state"><div>밀린 할 일이 없어요.</div></div>}
    <Link href="/tasks" className="link-more open-tasks-all">할 일 모두 보기 →</Link>
  </section>;
}
