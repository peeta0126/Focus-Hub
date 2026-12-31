"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useId, useState, type FormEvent } from "react";
import { DateField } from "@/components/common/fields";
import { FillShapes } from "@/components/common/FillShape";
import { LoadingSkeleton } from "@/components/common/LoadingSkeleton";
import { Modal } from "@/components/common/Modal";
import { Toast, type ToastTone } from "@/components/common/Toast";
import { TaskDialog, type TaskDraft } from "@/components/dashboard/TaskDialog";
import { TaskRow } from "@/components/dashboard/TaskRow";
import { addDaysToDateString, emptyStringToNull, getLocalDateString } from "@/lib/date";
import { byTargetDate, daysLeftLabel, fetchSteps, mapGoal, type Step } from "@/lib/goals";
import { defaultCategory } from "@/lib/preferences";
import { createClient } from "@/lib/supabase/client";
import { deleteTask, saveTask, setTaskStatus } from "@/lib/tasks";
import type { Goal, Task } from "@/lib/types";
import { usePreferences } from "@/lib/usePreferences";
import { createUuid } from "@/lib/uuid";

type Session = { supabase: SupabaseClient; userId: string } | { error: string };

async function getSession(): Promise<Session> {
  const supabase = createClient();
  if (!supabase) return { error: "데이터베이스 연결 설정을 확인해주세요." };
  const { data: { user }, error } = await supabase.auth.getUser();
  return error || !user ? { error: "로그인 정보를 확인하지 못했습니다." } : { supabase, userId: user.id };
}

const inDueOrder = (steps: Step[]) => [...steps].sort((a, b) => a.dueDate.localeCompare(b.dueDate));

/** Goals with their steps. A step is a task, so it also shows in the calendar and the task list. */
export function GoalManager() {
  const today = getLocalDateString();
  const { categories } = usePreferences();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [steps, setSteps] = useState<Step[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [stepsMissing, setStepsMissing] = useState(false);
  const [goalEditor, setGoalEditor] = useState<{ goal: Goal | null } | null>(null);
  const [stepEditor, setStepEditor] = useState<Step | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: ToastTone } | null>(null);
  const notify = (message: string, tone: ToastTone = "success") => setToast({ message, tone });

  useEffect(() => {
    void (async () => {
      const session = await getSession();
      if ("error" in session) { setError(session.error); setLoading(false); return; }
      const [goalsResult, stepsResult] = await Promise.all([
        session.supabase.from("goals").select("*").eq("user_id", session.userId),
        fetchSteps(session.supabase, session.userId),
      ]);
      if (goalsResult.error || (stepsResult.error && !stepsResult.missing)) {
        console.error("Failed to load goals", goalsResult.error ?? stepsResult.error);
        setError("목표를 불러오지 못했습니다.");
      }
      setGoals((goalsResult.data ?? []).map(mapGoal));
      setSteps(stepsResult.steps);
      setStepsMissing(stepsResult.missing);
      setLoading(false);
    })();
  }, []);

  const saveGoal = async (title: string, targetDate: string) => {
    const editing = goalEditor?.goal ?? null;
    const session = await getSession();
    if ("error" in session) return session.error;
    const values = { title, target_date: emptyStringToNull(targetDate) };
    const id = editing?.id ?? createUuid();
    const { error: saveError } = editing
      ? await session.supabase.from("goals").update(values).eq("id", id).eq("user_id", session.userId)
      : await session.supabase.from("goals").insert({ id, user_id: session.userId, ...values });
    if (saveError) { console.error("Failed to save goal", saveError); return "목표를 저장하지 못했습니다."; }
    setGoals((current) => editing
      ? current.map((goal) => goal.id === id ? { ...goal, title, targetDate } : goal)
      : [...current, { id, title, description: "", targetDate, status: "active" }]);
    setGoalEditor(null);
    notify(editing ? "목표를 수정했어요." : "목표를 만들었어요. 이제 단계를 적어보세요.");
    return null;
  };

  const setGoalStatus = async (goal: Goal, status: Goal["status"]) => {
    const session = await getSession();
    const problem = "error" in session ? session.error : (await session.supabase.from("goals").update({ status }).eq("id", goal.id).eq("user_id", session.userId)).error;
    if (problem) { console.error("Failed to update goal", problem); notify("목표를 저장하지 못했습니다.", "error"); return; }
    setGoals((current) => current.map((item) => item.id === goal.id ? { ...item, status } : item));
    notify(status === "completed" ? `“${goal.title}” 목표를 이뤘어요!` : "목표를 다시 시작했어요.");
  };

  const removeGoal = async (goal: Goal) => {
    if (!window.confirm(`“${goal.title}” 목표를 삭제할까요? 단계는 할 일에 그대로 남아요.`)) return;
    const session = await getSession();
    const problem = "error" in session ? session.error : (await session.supabase.from("goals").delete().eq("id", goal.id).eq("user_id", session.userId)).error;
    if (problem) { console.error("Failed to delete goal", problem); notify("목표를 삭제하지 못했습니다.", "error"); return; }
    setGoals((current) => current.filter((item) => item.id !== goal.id));
    setSteps((current) => current.filter((step) => step.goalId !== goal.id));
    notify("목표를 삭제했어요.");
  };

  const addStep = async (goal: Goal, title: string, dueDate: string) => {
    const step: Step = { id: createUuid(), title, description: "", status: "todo", priority: "medium", category: defaultCategory(categories.map((item) => item.name), "개인"), dueDate, goalId: goal.id };
    const session = await getSession();
    const result = "error" in session ? { taskSaved: false, error: session.error } : await saveTask(session.supabase, session.userId, step, true);
    if (result.taskSaved) setSteps((current) => inDueOrder([...current, step]));
    if (result.error) notify(result.error, "error");
    return result.taskSaved;
  };

  const saveStep = async (draft: TaskDraft) => {
    if (!stepEditor) return null;
    const step: Step = { ...stepEditor, ...draft, dueTime: draft.dueTime || undefined };
    const session = await getSession();
    if ("error" in session) return session.error;
    const result = await saveTask(session.supabase, session.userId, step, false);
    if (!result.taskSaved) return result.error;
    setSteps((current) => inDueOrder(current.map((item) => item.id === step.id ? step : item)));
    setStepEditor(null);
    notify(result.error ?? "단계를 수정했어요.", result.error ? "error" : "success");
    return null;
  };

  const toggleStep = async (task: Task) => {
    const status = task.status === "done" ? "todo" : "done";
    const apply = (next: Task["status"]) => setSteps((current) => current.map((step) => step.id === task.id ? { ...step, status: next } : step));
    apply(status);
    const session = await getSession();
    const problem = "error" in session ? session.error : await setTaskStatus(session.supabase, session.userId, task.id, status);
    if (problem) { apply(task.status); notify(problem, "error"); }
  };

  const removeStep = async (task: Task) => {
    if (!window.confirm(`“${task.title}” 단계를 삭제할까요? 할 일과 캘린더에서도 지워져요.`)) return;
    const session = await getSession();
    const problem = "error" in session ? session.error : await deleteTask(session.supabase, session.userId, task.id);
    if (problem) { notify(problem, "error"); return; }
    setSteps((current) => current.filter((step) => step.id !== task.id));
    setStepEditor(null);
    notify("단계를 삭제했어요.");
  };

  const card = (goal: Goal) => {
    const own = steps.filter((step) => step.goalId === goal.id);
    const done = own.filter((step) => step.status === "done").length;
    const completed = goal.status === "completed";
    return <article key={goal.id} className="card card-pad goal-card" aria-label={goal.title}>
      <header>
        <div><h2>{goal.title}</h2><p>{completed ? "이룬 목표" : daysLeftLabel(goal.targetDate, today)}{goal.targetDate && ` (${goal.targetDate.replaceAll("-", ".")})`}</p></div>
        <div className="row-actions">
          <button type="button" className="row-action" aria-label={`${goal.title} 수정`} onClick={() => setGoalEditor({ goal })}>✎</button>
          <button type="button" className="row-action danger" aria-label={`${goal.title} 삭제`} onClick={() => removeGoal(goal)}>×</button>
        </div>
      </header>
      {goal.description && <p className="goal-memo">{goal.description}</p>}
      {own.length > 0 && <div className="goal-fill"><FillShapes done={done} total={own.length} /><span>{done} / {own.length}</span></div>}
      <div>{own.map((step) => <TaskRow key={step.id} task={step} today={today} onToggle={toggleStep} onOpen={() => setStepEditor(step)} onDelete={removeStep} />)}</div>
      {!completed && !stepsMissing && <StepForm goal={goal} defaultDate={goal.targetDate || today} onAdd={addStep} />}
      {completed
        ? <button type="button" className="button" onClick={() => setGoalStatus(goal, "active")}>다시 시작하기</button>
        : own.length > 0 && done === own.length && <button type="button" className="button primary" onClick={() => setGoalStatus(goal, "completed")}>목표 완료하기</button>}
    </article>;
  };

  const sorted = [...goals].sort(byTargetDate);
  const reached = sorted.filter((goal) => goal.status === "completed");
  return <>
    <div className="toolbar"><button type="button" className="button primary" onClick={() => setGoalEditor({ goal: null })}>＋ 새 목표</button></div>
    {error && <p className="field-error" role="alert">{error}</p>}
    {stepsMissing && <p className="editor-hint" role="status">단계를 저장할 준비가 아직 끝나지 않았어요. 목표의 이름과 날짜는 지금도 정할 수 있어요.</p>}
    {loading ? <LoadingSkeleton /> : <div className="goal-cards">{sorted.filter((goal) => goal.status !== "completed").map(card)}</div>}
    {!loading && !error && goals.length === 0 && <div className="empty-state"><div>이루고 싶은 목표와 날짜를 정하고,<br />작은 단계로 나눠보세요.</div></div>}
    {reached.length > 0 && <details className="goal-reached"><summary>이룬 목표 {reached.length}개</summary><div className="goal-cards">{reached.map(card)}</div></details>}
    {goalEditor && <GoalDialog goal={goalEditor.goal} onClose={() => setGoalEditor(null)} onSave={saveGoal} />}
    {stepEditor && <TaskDialog task={stepEditor} defaultDate={stepEditor.dueDate} onClose={() => setStepEditor(null)} onSave={saveStep} onDelete={() => removeStep(stepEditor)} />}
    {toast && <Toast message={toast.message} tone={toast.tone} onDone={() => setToast(null)} />}
  </>;
}

function StepForm({ goal, defaultDate, onAdd }: { goal: Goal; defaultDate: string; onAdd: (goal: Goal, title: string, dueDate: string) => Promise<boolean> }) {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [adding, setAdding] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim() || adding) return;
    setAdding(true);
    const saved = await onAdd(goal, title.trim(), date || defaultDate);
    setAdding(false);
    if (saved) setTitle("");
  };
  return <form className="step-form" onSubmit={submit}>
    <input className="input" value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} placeholder="단계 입력" aria-label={`${goal.title} 새 단계`} />
    <input className="input" type="date" value={date || defaultDate} onChange={(event) => setDate(event.target.value)} aria-label={`${goal.title} 새 단계 날짜`} />
    <button type="submit" className="button primary" disabled={!title.trim() || adding}>추가</button>
  </form>;
}

function GoalDialog({ goal, onClose, onSave }: { goal: Goal | null; onClose: () => void; onSave: (title: string, targetDate: string) => Promise<string | null> }) {
  const id = useId();
  const [title, setTitle] = useState(goal?.title ?? "");
  const [date, setDate] = useState(goal?.targetDate ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim()) { setError("목표 이름을 입력해주세요."); return; }
    setSaving(true);
    const problem = await onSave(title.trim(), date);
    setSaving(false);
    if (problem) setError(problem);
  };
  return <Modal open title={goal ? "목표 수정" : "새 목표"} onClose={onClose}>
    <form className="form-grid" onSubmit={submit} noValidate>
      <div className="field field-title"><label htmlFor={`${id}-title`}>목표 이름</label><input id={`${id}-title`} className="input" value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} placeholder="목표 입력" /></div>
      <DateField label={<>언제까지 <small>(선택)</small></>} value={date} onChange={setDate} picks={[["한 달 뒤", 30], ["세 달 뒤", 90], ["반년 뒤", 180]].map(([label, days]) => ({ label: String(label), date: addDaysToDateString(getLocalDateString(), Number(days)) }))} />
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="button" onClick={onClose}>취소</button><button type="submit" className="button primary" disabled={saving}>{saving ? "저장 중…" : "저장"}</button></div>
    </form>
  </Modal>;
}
