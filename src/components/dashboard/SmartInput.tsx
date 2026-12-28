"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ORGANIZE_MAX_LENGTH, type OrganizeResponse } from "@/lib/organize";

interface SmartInputProps {
  timeZone: string;
  /** Registers or previews the result; resolves to true when the text is dealt with and can be cleared. */
  onOrganized: (result: OrganizeResponse) => Promise<boolean>;
}

/** One free-form box: a rough sentence or a long pasted message becomes events, tasks and notes. */
export function SmartInput({ timeZone, onOrganized }: SmartInputProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
    try {
      const response = await fetch("/api/organize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, timeZone }),
      });
      const data = await response.json() as OrganizeResponse & { error?: string };
      if (!response.ok) { setError(data.error ?? "정리하지 못했어요. 다시 시도해주세요."); return; }
      if (data.items.length === 0) { setError("일정이나 할 일을 찾지 못했어요. 조금 더 자세히 적어주세요."); return; }
      if (await onOrganized(data)) setText("");
    } catch (requestError) {
      console.error("Failed to organize text", requestError);
      setError("정리하지 못했어요. 네트워크를 확인하고 다시 시도해주세요.");
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter also confirms a Korean syllable that is still being composed; that must not submit.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void submit();
  };

  return <form className="smart-input" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
    <div className="smart-input-box">
      <textarea ref={field} rows={1} value={text} maxLength={ORGANIZE_MAX_LENGTH} readOnly={busy} onChange={(event) => setText(event.target.value)} onKeyDown={onKeyDown} placeholder="예: 금요일부터 일요일까지 여행" aria-label="일정이나 할 일을 편하게 적기" />
      <button type="submit" disabled={!text.trim() || busy}>{busy ? "정리 중…" : "정리"}</button>
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
  </form>;
}
