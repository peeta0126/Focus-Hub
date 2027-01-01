"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/common/Icon";
import { ORGANIZE_MAX_LENGTH, type OrganizeResponse } from "@/lib/organize";

/** Shown to a new account; a tap puts one in the box. */
const EXAMPLES = ["내일 3시 팀플 회의", "금요일까지 과제 제출", "매주 화요일 7시 운동"];

interface SmartInputProps {
  timeZone: string;
  /** Nothing was written down yet: show what can be typed. */
  firstTime?: boolean;
  /** Registers, deletes or previews the result; resolves to true when the text is dealt with and can be cleared. */
  onOrganized: (result: OrganizeResponse) => Promise<boolean>;
}

/** One free-form box: rough sentences or a pasted message become events, tasks and notes. Enter adds a line; only the button sends. */
export function SmartInput({ timeZone, firstTime = false, onOrganized }: SmartInputProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  /** A search or delete request that worked but found nothing. */
  const [notFound, setNotFound] = useState("");
  const [busy, setBusy] = useState(false);
  /** Web search costs more and takes longer, so it is off until asked for and off again after registering. */
  const [search, setSearch] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  // Grow with the text; CSS caps the height and scrolls beyond it.
  useLayoutEffect(() => {
    if (!field.current) return;
    field.current.style.height = "auto";
    field.current.style.height = `${field.current.scrollHeight}px`;
  }, [text]);

  const submit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError("");
    setNotFound("");
    try {
      const response = await fetch("/api/organize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, timeZone, search }),
      });
      const data = await response.json() as OrganizeResponse & { error?: string };
      if (!response.ok) { setError(data.error ?? "정리하지 못했어요. 다시 시도해주세요."); return; }
      if (data.items.length === 0 && data.source === "search") { setNotFound(data.notice ?? "조건에 맞는 일정을 찾지 못했어요."); return; }
      const missing = data.removal?.missing ?? [];
      if (missing.length) setNotFound(`${missing.map((target) => `“${target}”`).join(", ")}에 맞는 일정을 캘린더에서 찾지 못했어요. 할 일은 할 일 목록에서 지울 수 있어요.`);
      if (data.items.length === 0 && !data.removal?.events.length) {
        if (missing.length) return;
        setError("일정이나 할 일을 찾지 못했어요. 조금 더 자세히 적어주세요.");
        return;
      }
      if (await onOrganized(data)) setText("");
    } catch (requestError) {
      console.error("Failed to organize text", requestError);
      setError("정리하지 못했어요. 네트워크를 확인하고 다시 시도해주세요.");
    } finally {
      setBusy(false);
    }
  };

  return <form className="smart-input" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
    <span className="mascot mascot-body" aria-hidden="true" />
    <div className="smart-input-box">
      <textarea ref={field} rows={1} value={text} maxLength={ORGANIZE_MAX_LENGTH} readOnly={busy} onChange={(event) => setText(event.target.value)} placeholder={search ? "검색할 일정 입력" : "정리할 내용 입력"} aria-label="일정이나 할 일을 편하게 적기" />
      <button type="button" className="smart-search" aria-label="인터넷 검색" aria-pressed={search} title={search ? "인터넷 검색 켜짐" : "인터넷 검색 꺼짐"} disabled={busy} onClick={() => setSearch((value) => !value)}><Icon name="search" /><span>인터넷 검색</span></button>
      <button type="submit" className="smart-submit" disabled={!text.trim() || busy}>{search ? (busy ? "찾는 중…" : "찾기") : busy ? "정리 중…" : "정리"}</button>
      <span className="mascot mascot-paws" aria-hidden="true" />
    </div>
    {firstTime && !text && <div className="smart-examples" role="group" aria-label="이렇게 적어보세요">{EXAMPLES.map((example) => <button key={example} type="button" onClick={() => { setText(example); field.current?.focus(); }}>{example}</button>)}</div>}
    {notFound && <p className="smart-note" role="status">{notFound}</p>}
    {error && <p className="field-error" role="alert">{error}</p>}
  </form>;
}
