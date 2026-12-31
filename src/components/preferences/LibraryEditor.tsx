"use client";

import { useState } from "react";
import { Icon } from "@/components/common/Icon";
import { Modal } from "@/components/common/Modal";
import { BUILT_IN_LIBRARY, LIBRARY_ICONS, LIBRARY_LIMIT, libraryCategory, NAME_LIMIT, type LibraryItem } from "@/lib/preferences";
import { createClient } from "@/lib/supabase/client";
import { savePreferences, usePreferences } from "@/lib/usePreferences";
import { createUuid } from "@/lib/uuid";

const isBuiltIn = (id: string) => BUILT_IN_LIBRARY.some((item) => item.id === id);

export function LibraryEditor({ onClose }: { onClose: () => void }) {
  const { library } = usePreferences();
  const [drafts, setDrafts] = useState<LibraryItem[]>(library);
  const [picking, setPicking] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const update = (id: string, patch: Partial<LibraryItem>) => setDrafts((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  const move = (index: number, step: number) => setDrafts((current) => {
    const next = [...current];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    return next;
  });
  const hidden = BUILT_IN_LIBRARY.filter((item) => !drafts.some((draft) => draft.id === item.id));
  const full = drafts.length >= LIBRARY_LIMIT;

  const save = async () => {
    const cleaned = drafts.map((item) => ({ ...item, name: item.name.replace(/\s+/g, " ").trim() }));
    if (cleaned.some((item) => !item.name)) { setError("이름이 빈 항목이 있어요."); return; }
    const removed = library.filter((item) => !isBuiltIn(item.id) && !cleaned.some((draft) => draft.id === item.id));
    if (removed.length && !window.confirm(`${removed.map((item) => `“${item.name}”`).join(", ")} 항목을 지우면 안에 적은 기록도 함께 삭제돼요. 지울까요?`)) return;
    setSaving(true);
    if (removed.length) {
      const supabase = createClient();
      const { data: { user } } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
      const result = supabase && user
        ? await supabase.from("resources").delete().eq("user_id", user.id).in("category", removed.map((item) => libraryCategory(item.id)))
        : { error: new Error("Not authenticated") };
      if (result.error) { console.error("Failed to delete library records", result.error); setSaving(false); setError("기록을 삭제하지 못했습니다. 다시 시도해주세요."); return; }
    }
    const problem = await savePreferences({ library: cleaned });
    setSaving(false);
    if (problem) { setError(problem); return; }
    onClose();
  };

  return <Modal open title="라이브러리 편집" onClose={onClose}>
    <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <p className="editor-hint">메뉴에 둘 항목을 직접 정하세요. 새 항목은 제목, 내용, 링크를 모아 두는 공간이 돼요.</p>
      <ul className="editor-list">{drafts.map((item, index) => {
        const label = item.name || `${index + 1}번 항목`;
        return <li key={item.id}>
          <div className="editor-row">
            <button type="button" className="icon-choice" aria-expanded={picking === item.id} aria-label={`${label} 아이콘 바꾸기`} onClick={() => setPicking(picking === item.id ? "" : item.id)}><Icon name={item.icon} /></button>
            <input className="input" value={item.name} maxLength={NAME_LIMIT} placeholder="항목 이름 입력" aria-label={`${index + 1}번 항목 이름`} onChange={(event) => update(item.id, { name: event.target.value })} />
            <button type="button" className="row-icon" aria-label={`${label} 위로`} disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
            <button type="button" className="row-icon" aria-label={`${label} 아래로`} disabled={index === drafts.length - 1} onClick={() => move(index, 1)}>↓</button>
            <button type="button" className="row-icon danger" aria-label={`${label} ${isBuiltIn(item.id) ? "메뉴에서 빼기" : "삭제"}`} onClick={() => setDrafts((current) => current.filter((other) => other.id !== item.id))}>×</button>
          </div>
          {picking === item.id && <div className="color-choices" role="group" aria-label={`${label} 아이콘`}>{LIBRARY_ICONS.map((icon, number) => <button key={icon} type="button" className="icon-choice" aria-label={`${number + 1}번 아이콘`} aria-pressed={item.icon === icon} onClick={() => { update(item.id, { icon }); setPicking(""); }}><Icon name={icon} /></button>)}</div>}
        </li>;
      })}</ul>
      {!full && <div className="editor-adds">
        <button type="button" className="editor-add" onClick={() => setDrafts((current) => [...current, { id: createUuid().slice(0, 8), name: "", icon: "book" }])}>+ 새 항목 추가</button>
        {hidden.map((item) => <button key={item.id} type="button" className="editor-add" onClick={() => setDrafts((current) => [...current, item])}>+ {item.name} 다시 넣기</button>)}
      </div>}
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="button" onClick={onClose}>취소</button><button type="submit" className="button primary" disabled={saving}>{saving ? "저장 중…" : "저장"}</button></div>
    </form>
  </Modal>;
}
