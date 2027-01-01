// Sends due reminders as web push. Called every five minutes by the database (supabase/reminders-schedule.sql).
// Deployed without JWT checks: the caller proves itself with the secret kept in reminder_config.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

/** Shown to push services as the way to reach the sender. */
const CONTACT = "https://focus-hub-6oc2.vercel.app";
/** A late reminder is worse than none. */
const KEEP_SECONDS = 30 * 60;

Deno.serve(async (request: Request) => {
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: config, error } = await supabase.from("reminder_config").select("cron_secret,public_key,private_key").single();
  if (error) { console.error("Failed to read the configuration", error); return new Response("error", { status: 500 }); }
  if (request.headers.get("x-reminder-secret") !== config.cron_secret) return new Response("forbidden", { status: 403 });

  let { public_key: publicKey, private_key: privateKey } = config;
  if (!publicKey || !privateKey) {
    const keys = webpush.generateVAPIDKeys();
    // Only the first of two runs at once may set the keys; the other one picks them up next time.
    const { data: saved, error: saveError } = await supabase.from("reminder_config").update({ public_key: keys.publicKey, private_key: keys.privateKey }).is("public_key", null).select("only_row");
    if (saveError) { console.error("Failed to save the keys", saveError); return new Response("error", { status: 500 }); }
    if (!saved.length) return Response.json({ sent: 0 });
    ({ publicKey, privateKey } = keys);
  }

  const { data: reminders, error: claimError } = await supabase.rpc("claim_due_reminders");
  if (claimError) { console.error("Failed to find due reminders", claimError); return new Response("error", { status: 500 }); }

  let sent = 0;
  await Promise.all(reminders.map(async (item: { subscription_id: string; key: string; endpoint: string; p256dh: string; auth: string; title: string; body: string; url: string }) => {
    try {
      const details = webpush.generateRequestDetails(
        { endpoint: item.endpoint, keys: { p256dh: item.p256dh, auth: item.auth } },
        JSON.stringify({ title: item.title, body: item.body, url: item.url, tag: item.key }),
        { vapidDetails: { subject: CONTACT, publicKey, privateKey }, TTL: KEEP_SECONDS, urgency: "high" },
      );
      const response = await fetch(details.endpoint, { method: "POST", headers: details.headers, body: details.body, redirect: "manual", signal: AbortSignal.timeout(10_000) });
      await response.body?.cancel();
      if (response.ok) { sent += 1; return; }
      // The browser unsubscribed or the app was removed.
      if (response.status === 404 || response.status === 410) { await supabase.from("push_subscriptions").delete().eq("id", item.subscription_id); return; }
      throw new Error(`push service answered ${response.status}`);
    } catch (reason) {
      console.error("Failed to send a reminder", reason instanceof Error ? reason.message : "unknown");
      // Forget that it was sent, so the next run tries again while it is still due.
      await supabase.from("reminder_log").delete().eq("subscription_id", item.subscription_id).eq("key", item.key);
    }
  }));
  return Response.json({ sent });
});
