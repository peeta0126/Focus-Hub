"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AssetImage } from "./AssetImage";
import { ChoiceField, MoreFields, StepperField } from "./fields";
import { Modal } from "./Modal";
import { Toast } from "./Toast";
import { createClient } from "@/lib/supabase/client";
import { createUuid } from "@/lib/uuid";
import { getLocalDateString } from "@/lib/date";
import { CalendarPicker } from "./CalendarPicker";
import { LoadingSkeleton } from "./LoadingSkeleton";

export type SimpleValue = string | number | boolean | string[];
export type SimpleEntity = { id: string; title: string; description: string; [key: string]: SimpleValue };
export type SimpleField = { key: string; label: string; type?: "text" | "textarea" | "date" | "time" | "number" | "url" | "select" | "toggle" | "emoji" | "hidden"; options?: string[]; required?: boolean;
  placeholder?: string;
  /** Value of a new record; choices start at their first option. */
  initialValue?: string;
  /** Kept behind "더 적기" unless already filled in. */
  more?: boolean;
  /** Counts only. */
  unit?: string; min?: number; max?: number;
  /** Asked only while another field has this value. A stored value is kept either way. */
  showWhen?: { key: string; value: string };
};

const OPTION_LABEL: Record<string, string> = { daily: "매일", weekly: "매주" };

interface SimpleManagerProps {
  table: string;
  /** What one record is called; defaults to the table's usual word. */
  entityLabel?: string;
  /** Keeps only these rows. Must be stable between renders. */
  include?: (row: Record<string, unknown>) => boolean;
  colorOf?: (category: string) => string | undefined;
  initial: SimpleEntity[];
  fields: SimpleField[];
  emptyText: string;
  renderMeta: (item: SimpleEntity) => string;
  toDatabase: (item: SimpleEntity, userId: string) => Record<string, SimpleValue | null>;
  cardMode?: boolean;
  detailBase?: string;
  isItemLocked?: (item: SimpleEntity) => boolean;
  lockedItemMessage?: string;
  mobileTimeline?: boolean;
}

export function SimpleManager({ table, entityLabel: label, include, colorOf, initial, fields, emptyText, renderMeta, toDatabase, cardMode = false, detailBase, isItemLocked, lockedItemMessage, mobileTimeline = false }: SimpleManagerProps) {
  const entityLabel = label ?? ({ events: "일정", goals: "목표", habits: "습관", cs_study_logs: "학습 기록", resources: "자료" } as Record<string, string>)[table] ?? "항목";
  const [items, setItems] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SimpleEntity | null>(null);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [selectedDate, setSelectedDate] = useState(getLocalDateString());
  const visible = useMemo(() => items.filter((item) => `${item.title} ${item.description}`.toLowerCase().includes(query.toLowerCase())), [items, query]);

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) {
      console.error("Supabase is not configured");
      queueMicrotask(() => { setError("데이터베이스 연결 설정을 확인해주세요."); setLoading(false); });
      return;
    }
    supabase.auth.getUser().then(async ({ data: { user }, error: authError }) => {
      if (authError || !user) {
        setLoading(false);
        setItems([]);
        setError("로그인 정보를 확인하지 못했습니다.");
        return;
      }
      const { data, error: queryError } = await supabase.from(table).select("*").eq("user_id", user.id).order("updated_at", { ascending: false });
      if (queryError) {
        console.error(`Failed to load ${table}`, queryError);
        setLoading(false);
        setItems([]);
        setError("데이터를 불러오지 못했습니다.");
        return;
      }
      setError("");
      setLoading(false);
      setItems((data ?? []).filter((row) => !include || include(row)).map((source) => {
        const row = source as Record<string, unknown>;
        const entity: SimpleEntity = { id: String(row.id), title: String(row.title), description: String(row.description ?? row.key_points ?? "") };
        fields.forEach((field) => {
          if (field.key === "title" || field.key === "description") return;
          const databaseKey = field.key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
          const value = row[databaseKey];
          entity[field.key] = field.type === "number" ? Number(value ?? 0) : String(value ?? "");
        });
        if (typeof row.thumbnail === "string") entity.thumbnail = row.thumbnail;
        if (typeof row.active === "boolean") entity.active = row.active;
        if (typeof row.user_id === "string") entity.userId = row.user_id;
        if (typeof row.created_at === "string") entity.createdAt = row.created_at;
        if (typeof row.updated_at === "string") entity.updatedAt = row.updated_at;
        return entity;
      }));
    });
  }, [fields, include, table]);

  const close = useCallback(() => { setOpen(false); setEditing(null); }, []);
  const save = async (form: FormData) => {
    const missingRequiredField = fields.find((field) => field.required && String(form.get(field.key) ?? "").trim() === "");
    if (missingRequiredField) {
      setError(`${missingRequiredField.label} 항목을 입력해주세요.`);
      return;
    }
    const base: SimpleEntity = { id: editing?.id ?? createUuid(), title: String(form.get("title") ?? ""), description: String(form.get("description") ?? "") };
    fields.forEach((field) => {
      if (field.key === "title" || field.key === "description") return;
      const raw = form.get(field.key);
      base[field.key] = field.type === "number" ? Number(raw) : String(raw ?? "");
    });
    const updated = editing ? { ...editing, ...base } : base;
    const previousItems = items;
    setItems((current) => editing ? current.map((item) => item.id === editing.id ? updated : item) : [updated, ...current]);
    const supabase = createClient();
    if (!supabase) {
      setItems(previousItems);
      setError("데이터베이스 연결 설정을 확인해주세요.");
      return;
    }
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      setItems(previousItems);
      setError("로그인 정보를 확인하지 못했습니다.");
      return;
    }
    const databaseValue = toDatabase(updated, user.id);
    const result = editing
      ? await supabase.from(table).update(Object.fromEntries(Object.entries(databaseValue).filter(([key]) => !["id", "user_id", "created_at", "updated_at"].includes(key)))).eq("id", editing.id).eq("user_id", user.id)
      : await supabase.from(table).insert(databaseValue);
    if (result.error) {
      console.error(`Failed to save ${table}`, result.error);
      setItems(previousItems);
      setError("저장하지 못했습니다. 다시 시도해주세요.");
      return;
    }
    setError("");
    setToast(editing ? "항목을 수정했습니다." : "새 항목을 추가했습니다.");
    window.dispatchEvent(new CustomEvent("focus-hub:data-changed", { detail: { table } }));
    close();
  };
  const remove = async (item: SimpleEntity) => {
    if (!window.confirm(`“${item.title}”을 삭제할까요?`)) return;
    const previousItems = items;
    setItems((current) => current.filter((value) => value.id !== item.id));
    const supabase = createClient();
    if (!supabase) { setItems(previousItems); setError("데이터베이스 연결 설정을 확인해주세요."); return; }
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) { setItems(previousItems); setError("로그인 정보를 확인하지 못했습니다."); return; }
    const { error: deleteError } = await supabase.from(table).delete().eq("id", item.id).eq("user_id", user.id);
    if (deleteError) { console.error(`Failed to delete ${table}`, deleteError); setItems(previousItems); setError("삭제하지 못했습니다."); return; }
    setError("");
    setToast("항목을 삭제했습니다.");
    window.dispatchEvent(new CustomEvent("focus-hub:data-changed", { detail: { table } }));
  };

  const dateLabel = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "long", timeZone: "UTC" }).format(new Date(`${selectedDate}T12:00:00Z`));
  const timelineItems = visible.filter((item) => String(item.eventDate ?? "") === selectedDate).sort((a, b) => String(a.startTime ?? "99:99").localeCompare(String(b.startTime ?? "99:99")));

  return <>
    {error && <p className="field-error" role="alert">{error}</p>}
    {mobileTimeline && <section className="planner-workspace"><div className="planner-search search-wrap"><input className="input" aria-label="일정 검색" placeholder="일정 제목이나 내용 검색" value={query} onChange={(event) => setQuery(event.target.value)} /></div><CalendarPicker selected={selectedDate} onSelect={setSelectedDate} items={visible.map((item) => ({ date: String(item.eventDate), title: item.title, color: colorOf?.(String(item.category ?? "")) }))} /><div className="planner-agenda card card-pad"><div className="card-header"><div><span className="eyebrow">DAILY AGENDA</span><h2 className="card-title">{dateLabel}</h2></div><span className="count-badge">{timelineItems.length}개</span></div><div className="mobile-timeline">{timelineItems.map((item) => <article key={item.id} className="timeline-row"><time>{String(item.startTime || "종일").slice(0, 5)}</time><div className="timeline-card"><div><strong>{item.title}</strong><p>{String(item.startTime || "시간 미정").slice(0, 5)}{item.endTime ? ` – ${String(item.endTime).slice(0, 5)}` : ""}</p>{isItemLocked?.(item) && <Link className="linked-task-hint" href="/tasks">할 일에서 수정 →</Link>}</div><RowActions onEdit={() => { setEditing(item); setOpen(true); }} onRemove={() => remove(item)} disabled={isItemLocked?.(item) ?? false} disabledMessage={lockedItemMessage} /></div></article>)}{loading ? <LoadingSkeleton /> : timelineItems.length === 0 && <div className="timeline-empty">이 날의 일정이 비어 있어요.</div>}</div><button type="button" className="mobile-planner-add" onClick={() => { setEditing(null); setOpen(true); }}>＋ <span>새 일정 추가</span></button></div></section>}
    <div className={mobileTimeline ? "planner-all-items" : undefined}><div className="toolbar"><div className="search-wrap"><input className="input" aria-label="검색" placeholder="제목이나 내용 검색" value={query} onChange={(event) => setQuery(event.target.value)} /></div><button type="button" className="button primary" onClick={() => { setEditing(null); setOpen(true); }}>＋ 새 {entityLabel}</button></div>
    <div className={cardMode ? "section-grid" : "card content-card data-list"}>
      {visible.map((item) => cardMode ? <article className="card entity-card" key={item.id}>
        {typeof item.thumbnail === "string" && <div className="entity-thumbnail"><AssetImage src={item.thumbnail} alt={`${item.title} 썸네일`} sizes="(max-width: 767px) 100vw, 33vw" /></div>}
        <h3>{detailBase ? <Link href={`${detailBase}/${item.id}`}>{item.title}</Link> : item.title}</h3><p>{item.description}</p>
        {typeof item.progress === "number" && <div className="progress-track"><div className="progress-fill" style={{ width: `${item.progress}%` }} /></div>}
        <div className="entity-meta"><span>{renderMeta(item)}</span><RowActions onEdit={() => { setEditing(item); setOpen(true); }} onRemove={() => remove(item)} disabled={isItemLocked?.(item) ?? false} disabledMessage={lockedItemMessage} /></div>
      </article> : <article className="data-row" key={item.id}><div className="data-main"><strong>{/^https?:\/\//.test(String(item.url ?? "")) ? <a href={String(item.url)} target="_blank" rel="noreferrer">{item.title}</a> : item.title}</strong><p>{item.description || renderMeta(item)}</p></div>{renderMeta(item) && <span className="status-pill">{renderMeta(item)}</span>}<RowActions onEdit={() => { setEditing(item); setOpen(true); }} onRemove={() => remove(item)} disabled={isItemLocked?.(item) ?? false} disabledMessage={lockedItemMessage} /></article>)}
      {loading ? <LoadingSkeleton /> : visible.length === 0 && <div className="empty-state"><div><span>✦</span>{emptyText}</div></div>}
    </div></div>
    <Modal open={open} title={editing ? `${entityLabel} 수정` : `새 ${entityLabel}`} onClose={close}><EntityForm fields={fields} editing={editing} selectedDate={mobileTimeline ? selectedDate : undefined} colorOf={colorOf} error={error} onCancel={close} onSave={save} /></Modal>
    {toast && <Toast message={toast} onDone={() => setToast("")} />}
  </>;
}

interface EntityFormProps {
  fields: SimpleField[];
  editing: SimpleEntity | null;
  selectedDate?: string;
  colorOf?: (category: string) => string | undefined;
  error: string;
  onCancel: () => void;
  onSave: (form: FormData) => void;
}

/** Asks for what this kind of record needs, each field in the way that suits it. */
function EntityForm({ fields, editing, selectedDate, colorOf, error, onCancel, onSave }: EntityFormProps) {
  const stored = (field: SimpleField) => String(editing?.[field.key] ?? (field.key === "eventDate" ? selectedDate : undefined) ?? "");
  const starting = (field: SimpleField) => stored(field) || (editing ? "" : field.initialValue ?? "") || (field.type === "select" ? field.options?.[0] ?? "" : "");
  const [picked, setPicked] = useState<Record<string, string>>(() => Object.fromEntries(fields.filter((field) => field.type === "select").map((field) => [field.key, starting(field)])));

  const control = (field: SimpleField, index: number) => {
    const id = `entity-${field.key}`;
    const value = starting(field);
    if (field.type === "hidden" || (field.showWhen && picked[field.showWhen.key] !== field.showWhen.value)) return <input key={field.key} name={field.key} type="hidden" defaultValue={field.type === "number" ? value || String(field.min ?? 0) : value} />;
    if (field.type === "select") {
      const options = [...new Set([...(value ? [value] : []), ...(field.options ?? [])])].sort((a, b) => (field.options ?? []).indexOf(a) - (field.options ?? []).indexOf(b));
      return <ChoiceField key={field.key} label={field.label} name={field.key} value={picked[field.key]} onChange={(next) => setPicked((current) => ({ ...current, [field.key]: next }))} options={options.map((option) => ({ value: option, label: OPTION_LABEL[option] ?? option, hl: colorOf?.(option) }))} />;
    }
    if (field.type === "number") return <StepperField key={field.key} label={field.label} name={field.key} unit={field.unit ?? ""} min={field.min ?? 0} max={field.max ?? 99} defaultValue={Number(value) || (field.min ?? 0)} />;
    if (field.type === "toggle") return <label key={field.key} className="choice toggle-choice"><input type="checkbox" name={field.key} value="true" defaultChecked={value === "true"} /><span>★ {field.label}</span></label>;
    if (field.type === "emoji") return <EmojiField key={field.key} id={id} name={field.key} label={field.label} initialValue={value} options={field.options ?? []} />;
    return <div className={`field${index === 0 ? " field-title" : ""}${field.type === "time" ? " half" : ""}`} key={field.key}><label htmlFor={id}>{field.label}</label>{field.type === "textarea"
      ? <textarea id={id} className="input" name={field.key} rows={3} defaultValue={value} required={field.required} placeholder={field.placeholder} />
      : <input id={id} className="input" name={field.key} type={field.type ?? "text"} defaultValue={value} required={field.required} placeholder={field.placeholder} />}</div>;
  };

  const more = fields.filter((field) => field.more);
  return <form className="form-grid" onSubmit={(event) => { event.preventDefault(); onSave(new FormData(event.currentTarget)); }}>
    {error && <p className="field-error" role="alert">{error}</p>}
    {fields.filter((field) => !field.more).map(control)}
    {more.length > 0 && <MoreFields label={more.map((field) => field.label).join(", ")} filled={more.some((field) => { const value = stored(field); return value !== "" && value !== "false"; })}>{more.map((field) => control(field, -1))}</MoreFields>}
    <div className="form-actions"><button type="button" className="button" onClick={onCancel}>취소</button><button className="button primary">저장</button></div>
  </form>;
}

/** Ready-made pictures first; any other emoji can be typed in the last box. */
function EmojiField({ id, name, label, initialValue, options }: { id: string; name: string; label: string; initialValue: string; options: string[] }) {
  const [value, setValue] = useState(initialValue || options[0] || "");
  const own = options.includes(value) ? "" : value;
  return <div className="field" role="group" aria-label={label}><span className="field-label">{label}</span><input type="hidden" name={name} value={value} /><div className="emoji-options">
    {options.map((emoji) => <button key={emoji} type="button" className={`emoji-option${value === emoji ? " active" : ""}`} onClick={() => setValue(emoji)} aria-label={`${emoji} 고르기`} aria-pressed={value === emoji}>{emoji}</button>)}
    <input id={id} className={`emoji-option emoji-own${own ? " active" : ""}`} value={own} maxLength={8} placeholder="직접" aria-label="이모지 직접 입력" onChange={(event) => setValue(event.target.value.trim() || options[0] || "")} />
  </div></div>;
}

function RowActions({ onEdit, onRemove, disabled = false, disabledMessage }: { onEdit: () => void; onRemove: () => void; disabled?: boolean; disabledMessage?: string }) {
  const message = disabled ? disabledMessage : undefined;
  return <div className="row-actions"><button type="button" className="row-action" onClick={onEdit} disabled={disabled} title={message} aria-label={message ? `수정 불가: ${message}` : "수정"}>✎</button><button type="button" className="row-action danger" onClick={onRemove} disabled={disabled} title={message} aria-label={message ? `삭제 불가: ${message}` : "삭제"}>×</button></div>;
}
