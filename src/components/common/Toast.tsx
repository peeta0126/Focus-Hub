"use client";

import { useEffect, useRef } from "react";

export type ToastTone = "info" | "success" | "error";

const toneIcon: Record<ToastTone, string> = { info: "i", success: "✓", error: "!" };

interface ToastProps {
  message: string;
  onDone: () => void;
  tone?: ToastTone;
  /** Optional button such as undo; the toast then stays up longer. */
  action?: { label: string; run: () => void };
}

export function Toast({ message, onDone, tone = "info", action }: ToastProps) {
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);
  useEffect(() => { const timer = window.setTimeout(() => done.current(), action ? 10_000 : 5000); return () => window.clearTimeout(timer); }, [message, action]);
  return <div className={`toast toast-${tone}`} role={tone === "error" ? "alert" : "status"}>
    <span className="toast-icon" aria-hidden="true">{toneIcon[tone]}</span>
    <span className="toast-message">{message}</span>
    {action && <button type="button" className="toast-action" onClick={action.run}>{action.label}</button>}
    <button type="button" onClick={onDone} aria-label="알림 닫기">×</button>
  </div>;
}
