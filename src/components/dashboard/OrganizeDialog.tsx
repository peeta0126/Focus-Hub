"use client";

import { useState } from "react";
import { defaultCategory } from "@/lib/preferences";
import { usePreferences } from "@/lib/usePreferences";
import { Modal } from "@/components/common/Modal";
import type { OrganizedItem, OrganizeResponse } from "@/lib/organize";

interface DraftItem extends OrganizedItem {
  key: string;
  include: boolean;
}

interface OrganizeDialogProps {
  result: OrganizeResponse;
  onClose: () => void;
  /** Saves the chosen items; resolves to an error and the items still to save, or null when everything saved. */
  onRegister: (items: OrganizedItem[]) => Promise<{ error: string; failed: OrganizedItem[] } | null>;
}

const toDrafts = (items: OrganizedItem[]): DraftItem[] => items.map((item, index) => ({ ...item, key: `${index}-${item.title}`, include: true }));

const memoLink = (memo: string) => memo.match(/https?:\/\/\S+/)?.[0];

/** Review step for organized text: fix or drop items before they are saved. */
export function OrganizeDialog({ result: { items: found, source, notice }, onClose, onRegister }: OrganizeDialogProps) {
  const [items, setItems] = useState(() => toDrafts(found));
  const names = usePreferences().categories.map((item) => item.name);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const update = (key: string, patch: Partial<DraftItem>) => setItems((current) => current.map((item) => item.key === key ? { ...item, ...patch } : item));
  const chosen = items.filter((item) => item.include);
  const missingDate = chosen.some((item) => item.kind === "event" && !item.date);

  const register = async () => {
    if (!chosen.length || missingDate || busy) return;
    setBusy(true);
    setError("");
    const problem = await onRegister(chosen);
    setBusy(false);
    if (!problem) return;
    setError(problem.error);
    // Keep only what is left to save, so trying again cannot register anything twice.
    setItems(toDrafts(problem.failed));
  };

  return <Modal open title="정리 결과 확인" onClose={onClose}>
    <div className="form-grid">
      <p className={`organize-source ${source}`}>{notice || `${source === "ai" ? "AI가" : "기본 규칙으로"} 정리했어요. 틀린 부분은 고친 뒤 등록하세요.`}</p>
      <ul className="organize-list" aria-label="정리된 항목">
        {items.map((item, index) => <li key={item.key} className={`organize-item${item.include ? "" : " excluded"}`}>
          {(item.group || item.suggested) && <div className="organize-tags">
            {item.group && <span className="organize-group">{item.group}</span>}
            {item.suggested && <span className="organize-suggested" title="글에서 찾아 제안한 항목이에요">제안</span>}
          </div>}
          <div className="organize-item-head">
            <input type="checkbox" checked={item.include} onChange={(event) => update(item.key, { include: event.target.checked })} aria-label={`${index + 1}번 항목 등록`} />
            <div className="organize-kind" role="group" aria-label={`${index + 1}번 항목 종류`}>
              <button type="button" className={item.kind === "task" ? "active" : ""} aria-pressed={item.kind === "task"} onClick={() => update(item.key, { kind: "task", endDate: null, endTime: null, category: defaultCategory(names, "개인") })}>할 일</button>
              <button type="button" className={item.kind === "event" ? "active" : ""} aria-pressed={item.kind === "event"} onClick={() => update(item.key, { kind: "event", category: defaultCategory(names, "일정") })}>일정</button>
              <button type="button" className={item.kind === "note" ? "active" : ""} aria-pressed={item.kind === "note"} onClick={() => update(item.key, { kind: "note", category: "메모" })}>메모</button>
            </div>
            <input className="input organize-title" value={item.title} maxLength={100} onChange={(event) => update(item.key, { title: event.target.value })} aria-label={`${index + 1}번 항목 제목`} />
          </div>
          {item.kind !== "note" && <div className="organize-item-fields">
            <label>{item.kind === "event" ? "시작일" : "마감일"}<input type="date" className="input" value={item.date ?? ""} onChange={(event) => update(item.key, { date: event.target.value || null })} /></label>
            {item.kind === "event" && <label>종료일<input type="date" className="input" value={item.endDate ?? ""} min={item.date ?? undefined} onChange={(event) => update(item.key, { endDate: event.target.value || null })} /></label>}
            <label>{item.kind === "event" ? "시작 시간" : "시간"}<input type="time" className="input" value={item.startTime ?? ""} onChange={(event) => update(item.key, { startTime: event.target.value || null })} /></label>
            {item.kind === "event" && <label>종료 시간<input type="time" className="input" value={item.endTime ?? ""} onChange={(event) => update(item.key, { endTime: event.target.value || null })} /></label>}
          </div>}
          <label className="organize-memo">{item.kind === "note" ? "메모 내용" : "메모 (선택)"}<textarea className="input" rows={item.kind === "note" ? 5 : 2} value={item.memo} onChange={(event) => update(item.key, { memo: event.target.value })} /></label>
          {memoLink(item.memo) && <a className="organize-link" href={memoLink(item.memo)} target="_blank" rel="noopener noreferrer">{source === "search" ? "출처 열기" : "링크 열기"} ↗</a>}
          {item.include && item.kind === "event" && !item.date && <small className="field-error">일정은 시작일이 필요해요.</small>}
          {item.kind === "task" && !item.date && <small className="organize-hint">마감일이 없으면 오늘 할 일로 들어가요.</small>}
          {item.kind === "note" && <small className="organize-hint">노트에 저장돼요.</small>}
        </li>)}
      </ul>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="button" onClick={onClose}>취소</button>
        <button type="button" className="button primary" disabled={!chosen.length || missingDate || busy} onClick={register}>{busy ? "등록 중…" : `${chosen.length}개 등록`}</button>
      </div>
    </div>
  </Modal>;
}
