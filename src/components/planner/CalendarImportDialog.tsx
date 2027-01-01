"use client";

import { useId, useState } from "react";
import { ChoiceField } from "@/components/common/fields";
import { Modal } from "@/components/common/Modal";
import { addDaysToDateString, getLocalDateString } from "@/lib/date";
import { DEFAULT_EVENT_CATEGORY, importEvents } from "@/lib/events";
import type { ImportedEvent } from "@/lib/ics";
import { categoryChoices, defaultCategory } from "@/lib/preferences";
import { getSession } from "@/lib/session";
import { usePreferences } from "@/lib/usePreferences";

const YEAR = 365;
const PREVIEW = 5;

interface CalendarImportDialogProps {
  timeZone: string;
  onClose: () => void;
  onImported: (message: string) => void;
}

/** Brings in a copy of a Google calendar, from its iCal address or an exported file. */
export function CalendarImportDialog({ timeZone, onClose, onImported }: CalendarImportDialogProps) {
  const id = useId();
  const { categories, colorOf } = usePreferences();
  const today = getLocalDateString(timeZone);
  const [url, setUrl] = useState("");
  const [found, setFound] = useState<ImportedEvent[] | null>(null);
  const [past, setPast] = useState("no");
  const [category, setCategory] = useState(() => defaultCategory(categories.map((item) => item.name), DEFAULT_EVENT_CATEGORY));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const chosen = found?.filter((event) => past === "yes" || (event.endDate ?? event.date) >= today) ?? [];

  const read = async (load: () => Promise<string[]>) => {
    setBusy(true);
    setError("");
    try {
      const texts = await load();
      // The calendar reader is only needed here, so it is not part of the page.
      const { readCalendar } = await import("@/lib/ics");
      const events = texts.flatMap((text) => readCalendar(text, addDaysToDateString(today, -YEAR), addDaysToDateString(today, YEAR), timeZone));
      const unique = [...new Map(events.map((event) => [event.externalId, event])).values()];
      if (!unique.length) { setError("지난 1년부터 앞으로 1년 사이의 일정을 찾지 못했어요."); return; }
      if (!unique.some((event) => (event.endDate ?? event.date) >= today)) setPast("yes");
      setFound(unique);
    } catch (reason) {
      console.error("Failed to read a calendar", reason instanceof Error ? reason.message : "unknown");
      setError(reason instanceof Error && reason.name === "FeedError" ? reason.message : "캘린더 파일을 읽지 못했어요. Google 캘린더에서 내보낸 .ics나 .zip 파일인지 확인해주세요.");
    } finally {
      setBusy(false);
    }
  };

  const readUrl = () => read(async () => {
    const response = await fetch("/api/calendar-feed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) });
    if (!response.ok) {
      const { error: message } = await response.json().catch(() => ({})) as { error?: string };
      throw Object.assign(new Error(message ?? "캘린더를 불러오지 못했어요."), { name: "FeedError" });
    }
    return [await response.text()];
  });

  const save = async () => {
    setBusy(true);
    setError("");
    const session = await getSession();
    const problem = "error" in session ? session.error : await importEvents(session.supabase, session.userId, chosen, category);
    setBusy(false);
    if (problem) { setError(problem); return; }
    onImported(`일정 ${chosen.length}개를 가져왔어요.`);
  };

  return <Modal open title="Google 캘린더 가져오기" onClose={onClose}>
    {!found ? <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void readUrl(); }}>
      <div className="field"><label htmlFor={`${id}-url`}>캘린더 주소</label><input id={`${id}-url`} className="input" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="iCal 주소 붙여넣기" autoComplete="off" spellCheck={false} /></div>
      <details className="import-help"><summary>주소는 어디에 있나요?</summary><ol>
        <li>컴퓨터에서 <a href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noopener noreferrer">Google 캘린더 설정</a>을 열어요.</li>
        <li>왼쪽 ‘내 캘린더의 설정’에서 가져올 캘린더를 눌러요.</li>
        <li>맨 아래 ‘iCal 형식의 비공개 주소’를 복사해요.</li>
      </ol><p>이 주소를 아는 사람은 캘린더를 볼 수 있어요. 여기서는 한 번 읽을 때만 쓰고 저장하지 않아요.</p></details>
      <div className="field"><label htmlFor={`${id}-file`}>또는 내보낸 파일</label><input id={`${id}-file`} type="file" className="input" accept=".ics,.zip,text/calendar,application/zip" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void read(async () => (await import("@/lib/ics")).readIcsFiles(file)); }} /></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="button" onClick={onClose}>취소</button><button type="submit" className="button primary" disabled={busy || !url.trim()}>{busy ? "읽는 중…" : "불러오기"}</button></div>
    </form> : <div className="form-grid">
      <p className="organize-source">일정 {chosen.length}개를 가져올 수 있어요. 나중에 다시 가져오면 바뀐 일정만 고쳐지고, 두 번 들어가지 않아요.</p>
      <ul className="import-preview">{chosen.slice(0, PREVIEW).map((event) => <li key={event.externalId}><strong>{event.title}</strong><span>{event.date.replaceAll("-", ".")}{event.startTime ? ` ${event.startTime}` : ""}</span></li>)}{chosen.length > PREVIEW && <li><span>그리고 {chosen.length - PREVIEW}개 더</span></li>}</ul>
      <ChoiceField label="지난 일정도 가져올까요?" value={past} onChange={setPast} options={[{ value: "no", label: "오늘부터만" }, { value: "yes", label: "지난 1년도" }]} />
      <ChoiceField label="카테고리" value={category} onChange={setCategory} options={categoryChoices(categories, category).map((name) => ({ value: name, label: name, hl: colorOf(name) }))} />
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="button" disabled={busy} onClick={() => { setFound(null); setError(""); }}>뒤로</button><button type="button" className="button primary" disabled={busy || !chosen.length} onClick={save}>{busy ? "가져오는 중…" : `${chosen.length}개 가져오기`}</button></div>
    </div>}
  </Modal>;
}
