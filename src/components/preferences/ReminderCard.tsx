"use client";

import { useEffect, useState } from "react";
import { ChoiceField } from "@/components/common/fields";
import { pushObstacle, readReminders, turnOffReminders, turnOnReminders, updateReminders, type PushObstacle, type ReminderSettings } from "@/lib/push";

const START: ReminderSettings = { eventMinutes: 30, eveningSummary: true };
const OBSTACLES: Record<PushObstacle, string> = {
  "ios-browser": "아이폰과 아이패드에서는 Safari의 공유 버튼에서 ‘홈 화면에 추가’를 누른 뒤, 홈 화면의 앱에서 알림을 켤 수 있어요.",
  unsupported: "이 브라우저는 알림을 지원하지 않아요. Chrome이나 Edge, Safari에서 열어주세요.",
  blocked: "이 사이트의 알림이 막혀 있어요. 브라우저 설정에서 알림을 허용한 뒤 새로고침해주세요.",
};

/** Reminders are set per device: a phone can ring while the computer stays quiet. */
export function ReminderCard() {
  const [state, setState] = useState<{ obstacle: PushObstacle | null; settings: ReminderSettings | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    void readReminders().catch(() => null).then((settings) => { if (current) setState({ obstacle: pushObstacle(), settings }); });
    return () => { current = false; };
  }, []);

  const run = async (action: () => Promise<string | null | void>, settings: ReminderSettings | null) => {
    setBusy(true);
    const problem = await action();
    setBusy(false);
    setError(problem ?? "");
    setState((current) => ({ obstacle: pushObstacle(), settings: problem ? current?.settings ?? null : settings }));
  };

  const settings = state?.settings ?? null;
  const change = async (next: ReminderSettings) => {
    setState({ obstacle: null, settings: next }); // The choice shows at once, and goes back if it could not be saved.
    const problem = await updateReminders(next);
    setError(problem ?? "");
    if (problem) setState({ obstacle: pushObstacle(), settings });
  };
  return <section className="card card-pad reminder-card">
    <div className="card-header"><h2 className="card-title">알림</h2>{settings && <button type="button" className="card-action" disabled={busy} onClick={() => run(turnOffReminders, null)}>끄기</button>}</div>
    {state?.obstacle ? <p className="editor-hint">{OBSTACLES[state.obstacle]}</p> : !settings ? <>
      <p className="editor-hint">일정 시작 전과 전날 저녁에 이 기기로 알려줘요.</p>
      <button type="button" className="button primary" disabled={!state || busy} onClick={() => run(() => turnOnReminders(START), START)}>{busy ? "켜는 중…" : "이 기기에서 알림 켜기"}</button>
    </> : <div className="form-grid">
      <ChoiceField label="시간이 있는 일정과 할 일" value={String(settings.eventMinutes)} onChange={(value) => void change({ ...settings, eventMinutes: value === "null" ? null : Number(value) })} options={[{ value: "10", label: "10분 전" }, { value: "30", label: "30분 전" }, { value: "60", label: "1시간 전" }, { value: "null", label: "안 받기" }]} />
      <ChoiceField label="전날 저녁 8시에 내일 할 일" value={String(settings.eveningSummary)} onChange={(value) => void change({ ...settings, eveningSummary: value === "true" })} options={[{ value: "true", label: "받기" }, { value: "false", label: "안 받기" }]} />
    </div>}
    {error && <p className="field-error" role="alert">{error}</p>}
  </section>;
}
