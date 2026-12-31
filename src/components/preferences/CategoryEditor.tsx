"use client";

import { useState } from "react";
import { Modal } from "@/components/common/Modal";
import { CATEGORY_LIMIT, HIGHLIGHTS, NAME_LIMIT, type Category, type HighlightId } from "@/lib/preferences";
import { createClient } from "@/lib/supabase/client";
import { savePreferences, usePreferences } from "@/lib/usePreferences";
import { createUuid } from "@/lib/uuid";

type Draft = Category & { key: string; original?: string };
export type CategoryRenames = Record<string, string>;

/** Moves tasks and events to a category's new name. */
async function renameRecords(renames: CategoryRenames): Promise<string | null> {
  if (!Object.keys(renames).length) return null;
  const supabase = createClient();
  const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!supabase || !user) return "로그인 정보를 확인하지 못했습니다.";
  for (const [from, to] of Object.entries(renames)) for (const table of ["tasks", "events"]) {
    const { error } = await supabase.from(table).update({ category: to }).eq("user_id", user.id).eq("category", from);
    if (error) { console.error("Failed to rename category", table, error); return "카테고리 이름을 바꾸지 못했습니다. 다시 시도해주세요."; }
  }
  return null;
}

export function CategoryEditor({ onClose, onSaved }: { onClose: () => void; onSaved?: (renames: CategoryRenames) => void }) {
  const { categories } = usePreferences();
  const [drafts, setDrafts] = useState<Draft[]>(() => categories.map((item) => ({ ...item, key: item.name, original: item.name })));
  const [picking, setPicking] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const update = (key: string, patch: Partial<Category>) => setDrafts((current) => current.map((item) => item.key === key ? { ...item, ...patch } : item));

  const add = () => {
    const used = new Set(drafts.map((item) => item.color));
    const color: HighlightId = HIGHLIGHTS.find((item) => !used.has(item.id))?.id ?? "blue";
    setDrafts((current) => [...current, { key: createUuid(), name: "", color }]);
  };

  const save = async () => {
    const cleaned = drafts.map((item) => ({ ...item, name: item.name.replace(/\s+/g, " ").trim() }));
    if (cleaned.some((item) => !item.name)) { setError("이름이 빈 카테고리가 있어요."); return; }
    if (new Set(cleaned.map((item) => item.name)).size !== cleaned.length) { setError("같은 이름이 두 번 있어요."); return; }
    const renamed = cleaned.filter((item) => item.original && item.original !== item.name);
    // Swapping names in one go would mix up the records of both.
    if (renamed.some((item) => renamed.some((other) => other.original === item.name))) { setError("이름을 서로 바꾸려면 한 번에 하나씩 저장해주세요."); return; }
    const renames = Object.fromEntries(renamed.map((item) => [item.original!, item.name]));
    setSaving(true);
    const problem = await renameRecords(renames) ?? await savePreferences({ categories: cleaned.map(({ name, color }) => ({ name, color })) });
    setSaving(false);
    if (problem) { setError(problem); return; }
    onSaved?.(renames);
    onClose();
  };

  return <Modal open title="카테고리와 색" onClose={onClose}>
    <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <p className="editor-hint">할 일과 일정에 쓰는 카테고리예요. 고른 색이 캘린더에 형광펜처럼 표시돼요.</p>
      <ul className="editor-list">{drafts.map((item, index) => {
        const label = item.name || `${index + 1}번 카테고리`;
        return <li key={item.key}>
          <div className="editor-row">
            <button type="button" className="color-button" data-hl={item.color} aria-expanded={picking === item.key} aria-label={`${label} 색 바꾸기`} onClick={() => setPicking(picking === item.key ? "" : item.key)} />
            <input className="input" value={item.name} maxLength={NAME_LIMIT} placeholder="카테고리 이름 입력" aria-label={`${index + 1}번 카테고리 이름`} onChange={(event) => update(item.key, { name: event.target.value })} />
            <button type="button" className="row-icon danger" aria-label={`${label} 삭제`} disabled={drafts.length === 1} onClick={() => setDrafts((current) => current.filter((other) => other.key !== item.key))}>×</button>
          </div>
          {picking === item.key && <div className="color-choices" role="group" aria-label={`${label} 색`}>{HIGHLIGHTS.map(({ id, name }) => <button key={id} type="button" className="color-button" data-hl={id} aria-label={name} title={name} aria-pressed={item.color === id} onClick={() => { update(item.key, { color: id }); setPicking(""); }} />)}</div>}
        </li>;
      })}</ul>
      {drafts.length < CATEGORY_LIMIT && <button type="button" className="editor-add" onClick={add}>+ 카테고리 추가</button>}
      <p className="editor-hint">카테고리를 지워도 그 안의 할 일과 일정은 남아요.</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="button" onClick={onClose}>취소</button><button type="submit" className="button primary" disabled={saving}>{saving ? "저장 중…" : "저장"}</button></div>
    </form>
  </Modal>;
}
