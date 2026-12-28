"use client";

import { useId, useState } from "react";
import { Modal } from "@/components/common/Modal";
import { ORGANIZE_MAX_LENGTH, type OrganizedItem, type OrganizeResponse, type OrganizeSource } from "@/lib/organize";

export interface DraftItem extends OrganizedItem {
  key: string;
  include: boolean;
}

interface OrganizeDialogProps {
  timeZone: string;
  onClose: () => void;
  /** Saves the chosen items; resolves to an error message, or null when everything saved. */
  onRegister: (items: DraftItem[]) => Promise<string | null>;
}

const PLACEHOLDER = "예)\n1. 인스타 게시물 올리기\n2. 오사카 여행 1/3~1/5\n3. 컴활 1급 필기 12/30 오후 2시\n4. 내일까지 과제 제출";

export function OrganizeDialog({ timeZone, onClose, onRegister }: OrganizeDialogProps) {
  const id = useId();
  const [text, setText] = useState("");
  const [items, setItems] = useState<DraftItem[] | null>(null);
  const [source, setSource] = useState<OrganizeSource>("ai");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const update = (key: string, patch: Partial<DraftItem>) => setItems((current) => current?.map((item) => item.key === key ? { ...item, ...patch } : item) ?? null);
  const chosen = items?.filter((item) => item.include) ?? [];
  const missingDate = chosen.some((item) => item.kind === "event" && !item.date);

  const organize = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/organize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, timeZone }),
      });
      const data = await response.json() as OrganizeResponse & { error?: string };
      if (!response.ok) { setError(data.error ?? "정리하지 못했어요. 다시 시도해주세요."); return; }
      if (data.items.length === 0) { setError("정리할 일정이나 할 일을 찾지 못했어요. 내용을 조금 더 붙여넣어 보세요."); return; }
      setItems(data.items.map((item, index) => ({ ...item, key: `${index}-${item.title}`, include: true })));
      setSource(data.source);
      setNotice(data.notice ?? "");
    } catch (requestError) {
      console.error("Failed to organize pasted text", requestError);
      setError("정리하지 못했어요. 네트워크를 확인하고 다시 시도해주세요.");
    } finally {
      setBusy(false);
    }
  };

  const register = async () => {
    if (!chosen.length || missingDate || busy) return;
    setBusy(true);
    setError("");
    const message = await onRegister(chosen);
    setBusy(false);
    if (message) setError(message);
  };

  return <Modal open title={items ? "정리 결과 확인" : "붙여넣어서 정리하기"} onClose={onClose}>
    {!items ? <div className="form-grid">
      <div className="field">
        <label htmlFor={`${id}-text`}>문자 · 카톡 · 메모 내용</label>
        <textarea id={`${id}-text`} className="input organize-input" rows={9} value={text} maxLength={ORGANIZE_MAX_LENGTH} placeholder={PLACEHOLDER} onChange={(event) => setText(event.target.value)} />
        <small className="organize-hint">할 일 목록, 카톡, 안내문 그대로 붙여넣어도 돼요. 할 일·일정·메모로 나눠서 보여주고, 등록 전에 한 번 더 확인할 수 있어요. ({text.length.toLocaleString()} / {ORGANIZE_MAX_LENGTH.toLocaleString()}자)</small>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="button" onClick={onClose}>취소</button>
        <button type="button" className="button primary" disabled={!text.trim() || busy} onClick={organize}>{busy ? "정리 중…" : "정리하기"}</button>
      </div>
    </div> : <div className="form-grid">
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
              <button type="button" className={item.kind === "task" ? "active" : ""} aria-pressed={item.kind === "task"} onClick={() => update(item.key, { kind: "task", endDate: null, endTime: null, category: "개인" })}>할 일</button>
              <button type="button" className={item.kind === "event" ? "active" : ""} aria-pressed={item.kind === "event"} onClick={() => update(item.key, { kind: "event", category: "일정" })}>일정</button>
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
          {item.include && item.kind === "event" && !item.date && <small className="field-error">일정은 시작일이 필요해요.</small>}
          {item.kind === "task" && !item.date && <small className="organize-hint">마감일이 없으면 오늘 할 일로 들어가요.</small>}
          {item.kind === "note" && <small className="organize-hint">노트에 저장돼요.</small>}
        </li>)}
      </ul>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="button form-delete" onClick={() => { setItems(null); setError(""); }}>다시 붙여넣기</button>
        <button type="button" className="button" onClick={onClose}>취소</button>
        <button type="button" className="button primary" disabled={!chosen.length || missingDate || busy} onClick={register}>{busy ? "등록 중…" : `${chosen.length}개 등록`}</button>
      </div>
    </div>}
  </Modal>;
}
