"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Toast, type ToastTone } from "@/components/common/Toast";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { PageHeading } from "@/components/layout/PageHeading";
import { ThemePicker } from "@/components/layout/ThemeToggle";
import { PreferenceCards } from "@/components/preferences/PreferenceCards";
import { ReminderCard } from "@/components/preferences/ReminderCard";
import { DEFAULT_TIME_ZONE } from "@/lib/date";
import { getSession } from "@/lib/session";
import "../collection.css";

export default function SettingsPage() {
  const [location, setLocation] = useState("");
  const [timeZone, setTimeZone] = useState(DEFAULT_TIME_ZONE);
  const [toast, setToast] = useState<{ message: string; tone: ToastTone } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const session = await getSession();
      if ("error" in session) { setToast({ message: session.error, tone: "error" }); setLoading(false); return; }
      const { data, error } = await session.supabase.from("settings").select("weather_location,timezone").eq("user_id", session.userId).maybeSingle();
      if (error) { console.error("Failed to load settings", error); setToast({ message: "설정을 불러오지 못했습니다.", tone: "error" }); }
      if (data) { setLocation(data.weather_location); setTimeZone(data.timezone); }
      setLoading(false);
    })();
  }, []);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const session = await getSession();
    if ("error" in session) { setToast({ message: session.error, tone: "error" }); return; }
    const { error } = await session.supabase.from("settings").upsert({ user_id: session.userId, weather_location: location.trim(), timezone: timeZone }, { onConflict: "user_id" });
    if (error) { console.error("Failed to save settings", error); setToast({ message: "설정을 저장하지 못했습니다.", tone: "error" }); return; }
    setToast({ message: "설정을 저장했습니다.", tone: "success" });
  };

  return <main className="page-wrap">
    <PageHeading title="설정">화면과 알림을 내게 맞게 바꿔보세요.</PageHeading>
    <div className="settings-stack plain-sections">
      <section className="card card-pad"><ThemePicker /></section>
      <ReminderCard />
      <PreferenceCards />
      <form className="card card-pad" onSubmit={save}>
        <div className="card-header"><h2 className="card-title">날씨</h2></div>
        <div className="field"><label htmlFor="location">날씨 지역</label><div className="inline-form"><input id="location" className="input" value={location} maxLength={40} placeholder="예: 서울" onChange={(event) => setLocation(event.target.value)} disabled={loading} /><button className="button primary" disabled={loading}>저장</button></div></div>
      </form>
      <section className="card card-pad"><div className="card-header"><h2 className="card-title">계정</h2></div><LogoutButton className="button" /></section>
    </div>
    {toast && <Toast message={toast.message} tone={toast.tone} onDone={() => setToast(null)} />}
  </main>;
}
