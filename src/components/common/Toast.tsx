"use client";

import { useEffect, useRef } from "react";

export type ToastTone = "info" | "success" | "error";

const toneIcon: Record<ToastTone, string> = { info: "i", success: "✓", error: "!" };

export function Toast({ message, onDone, tone = "info" }: { message: string; onDone: () => void; tone?: ToastTone }) {
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);
  useEffect(() => { const timer = window.setTimeout(() => done.current(), 5000); return () => window.clearTimeout(timer); }, [message]);
  return <div className={`toast toast-${tone}`} role={tone === "error" ? "alert" : "status"}>
    <span className="toast-icon" aria-hidden="true">{toneIcon[tone]}</span>
    <span className="toast-message">{message}</span>
    <button type="button" onClick={onDone} aria-label="알림 닫기">×</button>
  </div>;
}
