"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FillShape, FillShapes } from "@/components/common/FillShape";
import { Icon } from "@/components/common/Icon";
import { getCalendarRange, getDateRangeStrings, getMonthRange, shiftMonth } from "@/lib/calendar";
import { DEFAULT_TIME_ZONE, getDateStringInTimeZone, getLocalDateString } from "@/lib/date";
import { calculateAllHabitStatistics, calculateHabitStatistics, wasActiveOn, type HabitCompletion, type TrackedHabit } from "@/lib/habits";
import { createClient } from "@/lib/supabase/client";

const weekdayLabels = ["일", "월", "화", "수", "목", "금", "토"];

function statValue(value: number | null, suffix = "") {
  return value === null ? "—" : `${value}${suffix}`;
}

export function MonthlyHabitTracker() {
  const [timeZone, setTimeZone] = useState(DEFAULT_TIME_ZONE);
  const today = getLocalDateString(timeZone);
  const [monthDate, setMonthDate] = useState(today);
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedHabitId, setSelectedHabitId] = useState("all");
  const [allHabits, setHabits] = useState<TrackedHabit[]>([]);
  const [records, setRecords] = useState<HabitCompletion[]>([]);
  const supabase = useMemo(() => createClient(), []);
  const [loading, setLoading] = useState(() => Boolean(supabase));
  const [error, setError] = useState(() => supabase ? "" : "습관 기록 연결 설정을 확인해주세요.");
  const [refreshKey, setRefreshKey] = useState(0);
  const requestId = useRef(0);
  const saving = useRef(0);
  const [saveError, setSaveError] = useState("");

  const monthRange = useMemo(() => getMonthRange(monthDate), [monthDate]);
  const calendarRange = useMemo(() => getCalendarRange(monthDate, "month"), [monthDate]);
  const dates = useMemo(() => getDateRangeStrings(calendarRange), [calendarRange]);
  // A deleted habit still belongs to the months before it was deleted.
  const habits = useMemo(() => allHabits.filter((habit) => !habit.endedDate || (habit.endedDate > monthRange.start && habit.createdDate < habit.endedDate) || records.some((record) => record.habitId === habit.id && record.completed && record.date < habit.endedDate!)), [allHabits, monthRange.start, records]);
  const selectedHabit = habits.find((habit) => habit.id === selectedHabitId) ?? null;

  useEffect(() => {
    const refresh = () => setRefreshKey((current) => current + 1);
    window.addEventListener("focus-hub:data-changed", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("focus-hub:data-changed", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setHabits([]);
        setRecords([]);
      }
      if (event === "SIGNED_IN") setRefreshKey((current) => current + 1);
    });
    return () => subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    if (!supabase) return;
    const currentRequest = ++requestId.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- A new external data range request starts when the month or refresh signal changes.
    setLoading(true);
    setError("");
    void (async () => {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) throw authError ?? new Error("Not authenticated");
      const userId = authData.user.id;
      const [settingsResult, habitsResult, recordsResult] = await Promise.all([
        supabase.from("settings").select("timezone").eq("user_id", userId).maybeSingle(),
        supabase.from("habits").select("id,title,icon,frequency,target_count,active,created_at,updated_at").eq("user_id", userId).order("created_at"),
        supabase.from("habit_records").select("habit_id,date,completed").eq("user_id", userId).gte("date", monthRange.start).lte("date", monthRange.end),
      ]);
      if (settingsResult.error) throw settingsResult.error;
      if (habitsResult.error) throw habitsResult.error;
      if (recordsResult.error) throw recordsResult.error;
      if (currentRequest !== requestId.current) return;
      const resolvedTimeZone = settingsResult.data?.timezone || DEFAULT_TIME_ZONE;
      const resolvedToday = getLocalDateString(resolvedTimeZone);
      setTimeZone(resolvedTimeZone);
      setMonthDate((current) => current === today ? resolvedToday : current);
      setSelectedDate((current) => current === today ? resolvedToday : current);
      const nextHabits = (habitsResult.data ?? []).map((row): TrackedHabit => ({ id: row.id, title: row.title, icon: row.icon ?? "✓", frequency: row.frequency === "weekly" ? "weekly" : "daily", targetCount: row.target_count, active: row.active, createdDate: getDateStringInTimeZone(new Date(row.created_at), resolvedTimeZone), endedDate: row.active ? undefined : getDateStringInTimeZone(new Date(row.updated_at), resolvedTimeZone) }));
      setHabits(nextHabits);
      setRecords((recordsResult.data ?? []).map((row): HabitCompletion => ({ habitId: row.habit_id, date: row.date, completed: row.completed })));
      setSelectedHabitId((current) => current === "all" || nextHabits.some((habit) => habit.id === current) ? current : "all");
    })().catch((queryError: unknown) => {
      if (currentRequest !== requestId.current) return;
      console.error("Failed to load monthly habit tracker", queryError);
      setHabits([]);
      setRecords([]);
      setError("이 달의 습관 기록을 불러오지 못했습니다.");
    }).finally(() => {
      if (currentRequest === requestId.current) setLoading(false);
    });
  }, [monthRange.end, monthRange.start, refreshKey, supabase, today]);

  const activeRecords = useMemo(() => {
    const ends = new Map(habits.map((habit) => [habit.id, habit.endedDate]));
    return records.filter((record) => { const end = ends.get(record.habitId); return ends.has(record.habitId) && (!end || record.date < end); });
  }, [habits, records]);

  const completedByDate = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const record of activeRecords) {
      if (!record.completed) continue;
      const ids = map.get(record.date) ?? new Set<string>();
      ids.add(record.habitId);
      map.set(record.date, ids);
    }
    return map;
  }, [activeRecords]);

  const statistics = useMemo(() => selectedHabit
    ? calculateHabitStatistics(selectedHabit, activeRecords, monthDate, today)
    : calculateAllHabitStatistics(habits, activeRecords, monthDate, today), [activeRecords, habits, monthDate, selectedHabit, today]);

  const moveMonth = useCallback((amount: number) => {
    setMonthDate((current) => {
      const next = shiftMonth(current, amount);
      const range = getMonthRange(next);
      const nextSelected = range.start <= today && today <= range.end ? today : range.start;
      setSelectedDate(nextSelected);
      return next;
    });
  }, [today]);

  const selectToday = useCallback(() => {
    setMonthDate(today);
    setSelectedDate(today);
  }, [today]);

  const toggle = async (habit: TrackedHabit, date: string, completed: boolean) => {
    const show = (value: boolean) => setRecords((current) => [...current.filter((record) => record.habitId !== habit.id || record.date !== date), { habitId: habit.id, date, completed: value }]);
    requestId.current += 1; // What is being loaded right now does not know about this change.
    setLoading(false);
    saving.current += 1;
    setSaveError("");
    show(completed);
    const { data: { session } } = await supabase!.auth.getSession();
    const result = session ? await supabase!.from("habit_records").upsert({ user_id: session.user.id, habit_id: habit.id, date, completed }, { onConflict: "habit_id,date" }) : { error: new Error("Not authenticated") };
    saving.current -= 1;
    if (result.error) {
      console.error("Failed to update habit record", result.error);
      show(!completed);
      setSaveError("습관 기록을 저장하지 못했어요. 다시 시도해주세요.");
    }
    if (!saving.current) setRefreshKey((current) => current + 1);
  };

  const monthLabel = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${monthDate}T12:00:00Z`));
  const selectedDateLabel = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "long", timeZone: "UTC" }).format(new Date(`${selectedDate}T12:00:00Z`));
  const selectedCompletions = completedByDate.get(selectedDate) ?? new Set<string>();
  // A habit counts from the day it was made, or earlier when it was recorded earlier.
  const listed = (date: string) => habits.filter((habit) => wasActiveOn(habit, date) || activeRecords.some((record) => record.habitId === habit.id && record.date === date));
  const dayHabits = listed(selectedDate);

  return <section className="card habit-tracker" aria-busy={loading}>
    <div className="habit-tracker-header">
      <div><h2>한 달 기록</h2></div>
      <label className="habit-select"><span>습관 선택</span><select value={selectedHabit?.id ?? "all"} onChange={(event) => setSelectedHabitId(event.target.value)} aria-label="통계를 확인할 습관"><option value="all">전체 습관</option>{habits.map((habit) => <option key={habit.id} value={habit.id}>{habit.icon} {habit.title}{habit.endedDate ? " (삭제함)" : ""}</option>)}</select></label>
    </div>
    <div className="habit-stat-grid" role="group" aria-label={`${monthLabel} 습관 통계`}>
      <div><span>완료 일수</span><strong>{statistics.completedDays}<small>일</small></strong></div>
      <div><span>달성률</span><strong>{statValue(statistics.achievementRate, "%")}</strong></div>
      <div><span>현재 연속</span><strong>{statValue(statistics.currentStreak, "일")}</strong></div>
      <div><span>최장 연속</span><strong>{statValue(statistics.longestStreak, "일")}</strong></div>
    </div>
    <div className="habit-tracker-body">
      <div className="habit-month-panel">
        <div className="habit-month-nav"><button type="button" aria-label="이전 달" onClick={() => moveMonth(-1)}><Icon name="chevron-left" /></button><div><strong>{monthLabel}</strong><button type="button" onClick={selectToday}>오늘</button></div><button type="button" aria-label="다음 달" onClick={() => moveMonth(1)}><Icon name="chevron-right" /></button></div>
        {error ? <p className="habit-tracker-message" role="alert">{error}</p> : null}
        <div className="habit-weekdays" aria-hidden="true">{weekdayLabels.map((label) => <span key={label}>{label}</span>)}</div>
        <div className="habit-month-grid" role="group" aria-label={`${monthLabel} 습관 완료 달력`}>
          {dates.map((date) => {
            const outside = date < monthRange.start || date > monthRange.end;
            const future = date > today;
            const completedIds = completedByDate.get(date) ?? new Set<string>();
            const completionCount = selectedHabit ? Number(completedIds.has(selectedHabit.id)) : completedIds.size;
            const inactive = selectedHabit ? !wasActiveOn(selectedHabit, date) : false;
            const nonTarget = selectedHabit?.frequency === "weekly" && completionCount === 0;
            const total = selectedHabit ? 1 : listed(date).length;
            const className = [`habit-day`, outside ? "outside" : "", future ? "future" : "", inactive || nonTarget ? "neutral" : "", date === today ? "today" : "", date === selectedDate ? "selected" : ""].filter(Boolean).join(" ");
            const stateText = selectedHabit ? (completionCount ? "완료" : inactive ? "기록 없음" : nonTarget ? "기록 없음" : "미완료") : `${total}개 중 ${completionCount}개 완료`;
            return <button key={date} type="button" className={className} disabled={outside} aria-label={`${date}, ${stateText}`} aria-pressed={date === selectedDate} onClick={() => setSelectedDate(date)}><span>{Number(date.slice(8))}</span>{!outside && !future && total > 0 && !(inactive && !completionCount) ? <><FillShape part={completionCount / total} />{!selectedHabit && completionCount > 0 ? <b aria-hidden="true">{completionCount}/{total}</b> : null}</> : null}</button>;
          })}
        </div>
        <div className="habit-legend" role="group" aria-label="그림이 뜻하는 것"><span><FillShape part={0} />아직</span><span><FillShape part={.5} />절반</span><span><FillShape part={1} />모두 완료</span></div>
        {selectedHabit?.frequency === "weekly" ? <p className="habit-method-note">일주일에 {selectedHabit.targetCount}번을 기준으로 달성률을 계산해요. 매일 하는 습관만 연속 기록이 나와요.</p> : !selectedHabit ? <p className="habit-method-note">연속 기록은 위에서 습관을 하나 고르면 볼 수 있어요.</p> : <p className="habit-method-note">습관을 만든 날부터 오늘까지로 달성률을 계산해요.</p>}
      </div>
      <aside className="habit-day-detail" aria-live="polite"><div className="habit-day-detail-head"><div><span>선택한 날짜</span><h3>{selectedDateLabel}</h3></div><span>{selectedCompletions.size} / {dayHabits.length}</span></div>{dayHabits.length > 0 && <FillShapes done={selectedCompletions.size} total={dayHabits.length} />}<div className="habit-record-list">{dayHabits.map((habit) => { const done = selectedCompletions.has(habit.id); return <button type="button" key={habit.id} className={done ? "habit-record done" : "habit-record"} aria-pressed={done} disabled={selectedDate > today && !done} onClick={() => void toggle(habit, selectedDate, !done)}><span className="habit-record-check" aria-hidden="true">{done ? "✓" : ""}</span><span className="habit-record-icon">{habit.icon}</span><strong title={habit.title}>{habit.title}</strong><small>{done ? "완료" : selectedDate > today ? "예정" : "미완료"}</small></button>; })}{!loading && dayHabits.length === 0 ? <p className="habit-empty">{habits.some((habit) => !habit.endedDate) ? "이날은 아직 만든 습관이 없어요." : "습관을 만들면 여기에 기록이 쌓여요."}</p> : null}</div>{saveError && <p className="field-error" role="alert">{saveError}</p>}</aside>
    </div>
  </section>;
}
