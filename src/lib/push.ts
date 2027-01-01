import { getSession } from "./session";

/** Minutes before an event, or null for no event reminders. */
export interface ReminderSettings { eventMinutes: number | null; eveningSummary: boolean }

/** Why this browser cannot get reminders, or null when it can. */
export type PushObstacle = "ios-browser" | "unsupported" | "blocked";

export function pushObstacle(): PushObstacle | null {
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) {
    // iPhones and iPads (which call themselves Mac) only allow this for apps on the Home Screen.
    const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);
    return apple ? "ios-browser" : "unsupported";
  }
  return Notification.permission === "denied" ? "blocked" : null;
}

async function currentSubscription() {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return await registration?.pushManager?.getSubscription() ?? null;
}

/** This device's choices, or null when it gets no reminders for the signed-in person. */
export async function readReminders(): Promise<ReminderSettings | null> {
  const subscription = await currentSubscription();
  const session = await getSession();
  if (!subscription || "error" in session) return null;
  const { data } = await session.supabase.from("push_subscriptions").select("event_minutes,evening_summary").eq("user_id", session.userId).eq("endpoint", subscription.endpoint).maybeSingle();
  return data ? { eventMinutes: data.event_minutes, eveningSummary: data.evening_summary } : null;
}

/** Turns reminders on for this device. Must run from a tap, since the browser asks for permission. */
export async function turnOnReminders(settings: ReminderSettings): Promise<string | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return "앱이 아직 준비되지 않았어요. 새로고침한 뒤 다시 눌러주세요.";
  if (await Notification.requestPermission() !== "granted") return "알림이 꺼져 있어요. 브라우저 설정에서 이 사이트의 알림을 허용해주세요.";
  const session = await getSession();
  if ("error" in session) return session.error;
  const { data: key, error: keyError } = await session.supabase.rpc("reminder_public_key");
  if (keyError || !key) { if (keyError) console.error("Failed to read the reminder key", keyError); return "알림 기능은 아직 준비 중이에요."; }
  try {
    // An address left over from another account or an older key is replaced.
    await (await registration.pushManager.getSubscription())?.unsubscribe();
    const subscription = (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })).toJSON();
    const { error } = await session.supabase.from("push_subscriptions").insert({
      user_id: session.userId, endpoint: subscription.endpoint, p256dh: subscription.keys?.p256dh, auth: subscription.keys?.auth,
      event_minutes: settings.eventMinutes, evening_summary: settings.eveningSummary,
    });
    if (error) throw error;
    return null;
  } catch (error) {
    console.error("Failed to turn on reminders", error);
    return "알림을 켜지 못했어요. 잠시 뒤 다시 시도해주세요.";
  }
}

export async function updateReminders(settings: ReminderSettings): Promise<string | null> {
  const subscription = await currentSubscription();
  const session = await getSession();
  if ("error" in session) return session.error;
  if (!subscription) return "알림을 다시 켜주세요.";
  const { error } = await session.supabase.from("push_subscriptions").update({ event_minutes: settings.eventMinutes, evening_summary: settings.eveningSummary }).eq("user_id", session.userId).eq("endpoint", subscription.endpoint);
  if (!error) return null;
  console.error("Failed to change reminders", error);
  return "알림 설정을 저장하지 못했어요.";
}

/** Also runs before signing out, so the next person on this device does not see someone else's plans. */
export async function turnOffReminders(): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  const session = await getSession();
  if (!("error" in session)) await session.supabase.from("push_subscriptions").delete().eq("user_id", session.userId).eq("endpoint", subscription.endpoint);
  await subscription.unsubscribe();
}
