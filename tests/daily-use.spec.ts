import { expect, test, type Page } from "@playwright/test";
import { deflateRawSync } from "node:zlib";
import { googleFeedUrl } from "../src/lib/calendar-feed";
import { readCalendar, readIcsFiles } from "../src/lib/ics";
import { parseWithRules } from "../src/lib/organize-rules";
import { repeatDates } from "../src/lib/repeat";
import { collapseSeries } from "../src/lib/tasks";
import type { Task } from "../src/lib/types";

const fixture = "http://127.0.0.1:54329";
const day = (offset = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offset * 86_400_000));
const stored = async (page: Page) => (await page.request.get(`${fixture}/__test/data`)).json();

async function signIn(page: Page) {
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.request.post(`${fixture}/__test/reset`);
  await page.request.post(`${fixture}/auth/v1/signup`, { data: { email: "daily@example.test", password: "Test-password-123!" } });
  const mail = await (await page.request.get(`${fixture}/__test/mail?email=daily@example.test`)).json();
  await page.goto(`/auth/confirm?type=signup&token_hash=${mail.token_hash}`);
  await expect(page).toHaveURL("/");
}

const ics = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Google Inc//Google Calendar 70.9054//EN",
  "BEGIN:VTIMEZONE", "TZID:America/New_York", "BEGIN:STANDARD", "DTSTART:19701101T020000", "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU", "TZOFFSETFROM:-0400", "TZOFFSETTO:-0500", "TZNAME:EST", "END:STANDARD",
  "BEGIN:DAYLIGHT", "DTSTART:19700308T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU", "TZOFFSETFROM:-0500", "TZOFFSETTO:-0400", "TZNAME:EDT", "END:DAYLIGHT", "END:VTIMEZONE",
  ...events.flatMap((event) => ["BEGIN:VEVENT", ...event.trim().split(/\n\s*/), "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");

test.describe("rules", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop", "no page involved"); });

  test("repetitions skip months without the day and stop at the last day", () => {
    expect(repeatDates("2027-01-31", { rule: "monthly", until: "2027-05-31" })).toEqual(["2027-01-31", "2027-03-31", "2027-05-31"]);
    expect(repeatDates("2027-01-01", { rule: "weekly", until: "2027-01-21" })).toEqual(["2027-01-01", "2027-01-08", "2027-01-15"]);
    expect(repeatDates("2027-01-01", { rule: "daily", until: "2030-01-01" })).toHaveLength(100);
    expect(repeatDates("2027-01-01", { rule: "none", until: "" })).toEqual(["2027-01-01"]);
  });

  test("a repeating task is listed once: the latest one due, or the next", () => {
    const task = (id: string, dueDate: string, seriesId?: string, status: Task["status"] = "todo"): Task => ({ id, title: id, status, priority: "medium", category: "개인", dueDate, seriesId });
    const list = [task("a1", "2027-01-01", "a"), task("a2", "2027-01-02", "a"), task("b1", "2027-01-03", "b"), task("x", "2027-01-03"), task("a3", "2027-01-04", "a"), task("b2", "2027-01-05", "b")];
    expect(collapseSeries(list, "2027-01-02").map((item) => item.id)).toEqual(["a2", "b1", "x"]);
  });

  test("the free organizer reads 매일, 매주 and 매달", () => {
    expect(parseWithRules("매주 월요일 9시 팀 회의", "2027-01-01")[0]).toMatchObject({ kind: "event", title: "팀 회의", date: "2027-01-04", startTime: "09:00", repeat: "weekly" });
    expect(parseWithRules("매일 영어 단어 외우기", "2027-01-01")[0]).toMatchObject({ kind: "task", title: "영어 단어 외우기", date: "2027-01-01", repeat: "daily" });
    expect(parseWithRules("매달 25일 월세 보내기", "2027-01-26")[0]).toMatchObject({ kind: "task", title: "월세 보내기", date: "2027-02-25", repeat: "monthly" });
    expect(parseWithRules("내일 회의", "2027-01-01")[0]).toMatchObject({ repeat: "none" });
  });

  test("a calendar file is read with time zones, several days, repetitions and their exceptions", () => {
    const text = ics(
      "UID:allday\nDTSTART;VALUE=DATE:20270110\nDTEND;VALUE=DATE:20270113\nSUMMARY:제주 여행",
      "UID:oneday\nDTSTART;VALUE=DATE:20270115\nDTEND;VALUE=DATE:20270116\nSUMMARY:생일",
      "UID:utc\nDTSTART:20270120T010000Z\nDTEND:20270120T023000Z\nSUMMARY:병원\nLOCATION:충무로\nDESCRIPTION:<b>신분증</b><br>챙기기",
      "UID:ny\nDTSTART;TZID=America/New_York:20270120T200000\nDTEND;TZID=America/New_York:20270120T210000\nSUMMARY:화상 통화",
      "UID:late\nDTSTART:20270121T130000Z\nDTEND:20270121T150000Z\nSUMMARY:자정까지",
      "UID:weekly\nDTSTART:20261201T000000Z\nDTEND:20261201T010000Z\nRRULE:FREQ=WEEKLY;BYDAY=TU\nEXDATE:20270112T000000Z\nSUMMARY:스터디",
      "UID:weekly\nRECURRENCE-ID:20270119T000000Z\nDTSTART:20270120T050000Z\nDTEND:20270120T060000Z\nSUMMARY:옮긴 스터디",
      "UID:weekly\nRECURRENCE-ID:20270126T000000Z\nDTSTART:20270126T000000Z\nDTEND:20270126T010000Z\nSTATUS:CANCELLED\nSUMMARY:스터디",
      "UID:gone\nDTSTART;VALUE=DATE:20270105\nSTATUS:CANCELLED\nSUMMARY:취소됨",
      "UID:old\nDTSTART;VALUE=DATE:20200105\nSUMMARY:옛날",
    );
    const events = readCalendar(text, "2027-01-01", "2027-02-02", "Asia/Seoul");
    const by = (title: string) => events.filter((event) => event.title === title);
    expect(by("제주 여행")).toMatchObject([{ date: "2027-01-10", endDate: "2027-01-12", startTime: null, endTime: null }]);
    expect(by("생일")).toMatchObject([{ date: "2027-01-15", endDate: null }]);
    expect(by("병원")).toMatchObject([{ date: "2027-01-20", startTime: "10:00", endTime: "11:30", description: "장소: 충무로\n신분증\n챙기기" }]);
    expect(by("화상 통화")).toMatchObject([{ date: "2027-01-21", startTime: "10:00", endTime: "11:00" }]);
    expect(by("자정까지")).toMatchObject([{ date: "2027-01-21", endDate: null, startTime: "22:00", endTime: "23:59" }]);
    expect(by("스터디").map((event) => event.date)).toEqual(["2027-01-05", "2027-02-02"]);
    expect(by("옮긴 스터디")).toMatchObject([{ date: "2027-01-20", startTime: "14:00" }]);
    expect(events).toHaveLength(8);
    expect(new Set(events.map((event) => event.externalId)).size).toBe(8);
    expect(() => readCalendar("안녕하세요", "2027-01-01", "2027-02-01", "Asia/Seoul")).toThrow();
  });

  test("the zip Google exports is opened", async () => {
    const name = Buffer.from("내 캘린더.ics");
    const text = Buffer.from(ics("UID:z\nDTSTART;VALUE=DATE:20270110\nSUMMARY:압축"));
    const data = deflateRawSync(text);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(text.length, 24); entry.writeUInt16LE(name.length, 28);
    const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + data.length, 16);
    const texts = await readIcsFiles(new Blob([Buffer.concat([local, name, data, entry, name, end])]));
    expect(texts).toEqual([text.toString()]);
  });

  test("only Google's calendar addresses are fetched", () => {
    const good = "https://calendar.google.com/calendar/ical/me%40gmail.com/private-0a1b2c/basic.ics";
    expect(googleFeedUrl(` ${good} `)).toBe(good);
    expect(googleFeedUrl(good.replace("https", "webcal"))).toBe(good);
    for (const bad of ["http://calendar.google.com/calendar/ical/a/public/basic.ics", "https://calendar.google.com.evil.test/calendar/ical/a/public/basic.ics", "https://x@calendar.google.com/calendar/ical/a/public/basic.ics", "https://calendar.google.com:8443/calendar/ical/a/public/basic.ics", "https://calendar.google.com/calendar/ical/../../url?q=x", "http://169.254.169.254/latest", "hello"]) expect(googleFeedUrl(bad), bad).toBeNull();
  });
});

test("an event repeats, one or all later ones change, and the rest can be deleted", async ({ page }) => {
  await signIn(page);
  await page.goto("/planner");
  const dialog = page.getByRole("dialog");
  const panel = page.locator(".tasks-card");
  await panel.getByRole("button", { name: "+ 이 날에 일정 추가" }).click();
  await dialog.getByLabel("일정 이름").fill("스터디");
  await dialog.getByText("반복, 메모 더 적기").click();
  await dialog.getByRole("radio", { name: "매주" }).check();
  await dialog.getByLabel("언제까지 반복할까요?").fill(day(21));
  await expect(dialog.getByText("4번 등록돼요.")).toBeVisible();
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  let events = (await stored(page)).events;
  expect(events.map((event: { event_date: string }) => event.event_date)).toEqual([day(), day(7), day(14), day(21)]);
  expect(new Set(events.map((event: { series_id: string }) => event.series_id)).size).toBe(1);

  await page.getByRole("button", { name: "다음 달" }).waitFor();
  await page.getByLabel("일정 검색").fill("스터디");
  const results = page.locator(".calendar-search-results");
  await results.getByRole("button").nth(1).click(); // newest first: the third one
  await dialog.getByLabel("일정 이름").fill("심화 스터디");
  await dialog.getByLabel("시작일").fill(day(15));
  await dialog.getByRole("radio", { name: "이후 모두" }).check();
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  events = (await stored(page)).events;
  expect(events.map((event: { title: string; event_date: string }) => [event.title, event.event_date])).toEqual([["스터디", day()], ["스터디", day(7)], ["심화 스터디", day(15)], ["심화 스터디", day(22)]]);

  await expect(results.getByRole("button", { name: /심화/ })).toHaveCount(2);
  await results.getByRole("button").nth(2).click();
  await dialog.getByRole("button", { name: "삭제", exact: true }).click();
  await dialog.getByRole("button", { name: "이후 모두" }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await stored(page)).events.length).toBe(1);
});

test("a repeating task is listed once, and the next one follows when it is done", async ({ page }) => {
  await signIn(page);
  await page.goto("/tasks");
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "＋ 새 할 일" }).click();
  await dialog.getByLabel("제목", { exact: true }).fill("단어 외우기");
  await dialog.getByText("반복, 시간, 우선순위, 메모 더 적기").click();
  await dialog.getByRole("radio", { name: "매일" }).check();
  await dialog.getByLabel("언제까지 반복할까요?").fill(day(3));
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const data = await stored(page);
  expect(data.tasks).toHaveLength(4);
  expect(data.events.map((event: { source_task_id: string }) => event.source_task_id).sort()).toEqual(data.tasks.map((task: { id: string }) => task.id).sort());
  const row = page.locator(".task-row");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("오늘");
  await row.getByRole("button", { name: "단어 외우기 완료 처리" }).click();
  await expect(row).toHaveCount(1);
  await expect(row).not.toContainText("오늘");
  await page.goto("/");
  await expect(page.locator(".open-tasks .task-row")).toHaveCount(1);
  // One of them goes, the others stay.
  await page.locator(".open-tasks .task-main").click();
  await dialog.getByRole("button", { name: "삭제", exact: true }).click();
  await dialog.getByRole("button", { name: "이것만" }).click();
  await expect.poll(async () => (await stored(page)).tasks.length).toBe(3);
});

test("a Google calendar comes in from a file or an address, and only once", async ({ page }) => {
  await signIn(page);
  await page.goto("/planner");
  const stamp = (offset: number) => day(offset).replaceAll("-", "");
  const file = (title: string) => ics(`UID:one\nDTSTART;VALUE=DATE:${stamp(1)}\nSUMMARY:${title}`, `UID:past\nDTSTART;VALUE=DATE:${stamp(-20)}\nSUMMARY:지난 일`, `UID:rep\nDTSTART;VALUE=DATE:${stamp(0)}\nRRULE:FREQ=DAILY;COUNT=3\nSUMMARY:약 먹기`);
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Google 캘린더 가져오기" }).click();
  await dialog.getByLabel("또는 내보낸 파일").setInputFiles({ name: "basic.ics", mimeType: "text/calendar", buffer: Buffer.from("not a calendar") });
  await expect(dialog.getByRole("alert")).toContainText("캘린더 파일을 읽지 못했어요");
  await dialog.getByLabel("또는 내보낸 파일").setInputFiles({ name: "basic.ics", mimeType: "text/calendar", buffer: Buffer.from(file("치과")) });
  await dialog.getByRole("radio", { name: "개인" }).check();
  await dialog.getByRole("button", { name: "4개 가져오기" }).click();
  await expect(page.getByRole("status")).toContainText("일정 4개를 가져왔어요");
  await expect(page.locator(".tasks-card")).toContainText("약 먹기");

  await page.getByRole("button", { name: "Google 캘린더 가져오기" }).click();
  await dialog.getByLabel("캘린더 주소").fill("https://example.com/basic.ics");
  await dialog.getByRole("button", { name: "불러오기" }).click();
  await expect(dialog.getByRole("alert")).toContainText("iCal 주소가 아니에요");
  await page.route("**/api/calendar-feed", (route) => route.fulfill({ contentType: "text/plain; charset=utf-8", body: file("치과 검진") }));
  await dialog.getByRole("button", { name: "불러오기" }).click();
  await dialog.getByRole("radio", { name: "지난 1년도" }).check();
  await dialog.getByRole("button", { name: "5개 가져오기" }).click();
  await expect(dialog).toHaveCount(0);
  const { events } = await stored(page);
  expect(events).toHaveLength(5);
  expect(events.find((event: { external_id: string }) => event.external_id === "one")).toMatchObject({ title: "치과 검진", category: "개인" });
});

test("a new account sees examples and first steps, and they leave once used", async ({ page }) => {
  await signIn(page);
  const start = page.getByRole("region", { name: "시작하기" });
  await expect(start).toBeVisible();
  await page.getByRole("button", { name: "매주 화요일 7시 운동" }).click();
  await page.getByRole("button", { name: "정리", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "1개 등록" }).click();
  await expect(page.getByRole("status")).toContainText("매주 반복");
  expect((await stored(page)).events.length + (await stored(page)).tasks.length).toBeGreaterThan(5);
  await page.reload();
  await expect(page.getByRole("group", { name: "이렇게 적어보세요" })).toHaveCount(0);
  await expect(start.locator("li").first()).toHaveClass("done");
  await start.getByRole("button", { name: "닫기" }).click();
  await page.reload();
  await expect(page.locator(".smart-input")).toBeVisible();
  await expect(start).toHaveCount(0);
});

test("reminders are turned on, changed and turned off for this device", async ({ page }) => {
  // No browser in the tests reaches a push service, so the browser's part is played here.
  await page.addInitScript(() => {
    let current: unknown = null;
    const subscription = { endpoint: "https://fcm.googleapis.com/fcm/send/test", toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/test", keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => { current = null; return true; } };
    const registration = { pushManager: { getSubscription: async () => current, subscribe: async () => { current = subscription; return subscription; } } };
    Object.defineProperty(navigator.serviceWorker, "getRegistration", { value: async () => registration });
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    Notification.requestPermission = async () => "granted";
  });
  await signIn(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "이 기기에서 알림 켜기" }).click();
  await expect(page.getByRole("radio", { name: "30분 전" })).toBeChecked();
  await page.getByRole("radio", { name: "1시간 전" }).check();
  await expect.poll(async () => (await stored(page)).push_subscriptions[0]?.event_minutes).toBe(60);
  await page.locator(".reminder-card").getByRole("button", { name: "끄기" }).click();
  await expect(page.getByRole("button", { name: "이 기기에서 알림 켜기" })).toBeVisible();
  expect((await stored(page)).push_subscriptions).toHaveLength(0);
});

test("a habit is checked from the habits page, for today or an earlier day", async ({ page }) => {
  await signIn(page);
  await page.goto("/habits");
  await page.getByRole("button", { name: "＋ 새 습관" }).or(page.getByRole("main").getByRole("button", { name: /^＋/ })).first().click();
  await page.getByRole("dialog").getByLabel("습관 이름").fill("물 마시기");
  await page.getByRole("dialog").getByRole("button", { name: "저장", exact: true }).click();
  const row = page.locator(".habit-day-detail").getByRole("button", { name: /물 마시기/ });
  await expect(row).toHaveAttribute("aria-pressed", "false");
  await row.click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".habit-day.today b")).toHaveText("1/1");
  await expect.poll(async () => (await stored(page)).habit_records[0]).toMatchObject({ date: day(), completed: true });
  await page.reload();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await row.click();
  await expect.poll(async () => (await stored(page)).habit_records[0]).toMatchObject({ completed: false });
  // It did not exist last month, and next month is still to come.
  await page.getByRole("button", { name: "이전 달" }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: "다음 달" }).click();
  await page.getByRole("button", { name: "다음 달" }).click();
  await expect(row).toBeDisabled();
  // A failed save goes back.
  await page.getByRole("button", { name: "오늘", exact: true }).click();
  await expect(row).toHaveAttribute("aria-pressed", "false");
  await page.route("**/rest/v1/habit_records**", (route) => route.request().method() === "POST" ? route.fulfill({ status: 500, json: { message: "no" } }) : route.fallback());
  await row.click();
  await expect(page.locator(".habit-day-detail").getByRole("alert")).toBeVisible();
  await expect(row).toHaveAttribute("aria-pressed", "false");
});

test("a deleted habit leaves from that day on and keeps its earlier records", async ({ page }) => {
  await signIn(page);
  const account = await (await page.request.post(`${fixture}/auth/v1/token?grant_type=password`, { data: { email: "daily@example.test", password: "Test-password-123!" } })).json();
  const seed = async (table: string, rows: Record<string, unknown>[]) => expect((await page.request.post(`${fixture}/rest/v1/${table}`, { headers: { Authorization: `Bearer ${account.access_token}` }, data: rows.map((row) => ({ user_id: account.user.id, ...row })) })).ok()).toBe(true);
  // The 1st to the 10th of last month, so that the whole story is in one month.
  const [year, month] = day().split("-").map(Number);
  const past = (date: number) => new Date(Date.UTC(year, month - 2, date, 3)).toISOString();
  const pastDay = (date: number) => past(date).slice(0, 10);
  await seed("habits", [
    { id: "00000000-0000-4000-8000-000000000001", title: "물 마시기", created_at: past(1) },
    { id: "00000000-0000-4000-8000-000000000002", title: "일기", created_at: past(1), updated_at: past(5), active: false },
    { id: "00000000-0000-4000-8000-000000000003", title: "오늘 만든 것" },
  ]);
  await seed("habit_records", [2, 3, 4].map((date) => ({ habit_id: "00000000-0000-4000-8000-000000000002", date: pastDay(date), completed: true })));
  await page.goto("/habits");
  const list = page.locator(".habit-day-detail .habit-record");
  const manager = page.locator(".habit-manager-section");
  await expect(list).toHaveText([/물 마시기/, /오늘 만든 것/]);
  await expect(manager).not.toContainText("일기");
  await page.getByRole("button", { name: "이전 달" }).click();
  await page.locator(`.habit-day[aria-label^="${pastDay(4)}"]`).click();
  await expect(list).toHaveText([/물 마시기/, /일기.*완료/]);
  await page.locator(`.habit-day[aria-label^="${pastDay(5)}"]`).click();
  await expect(list).toHaveText([/물 마시기/]);
  // Three of the four days it existed.
  await page.getByLabel("통계를 확인할 습관").selectOption({ label: "✓ 일기 (삭제함)" });
  await expect(page.locator(".habit-stat-grid")).toContainText("75%");

  page.on("dialog", (dialog) => { expect(dialog.message()).toContain("어제까지의 기록은 남아요"); void dialog.accept(); });
  await manager.locator(".data-row", { hasText: "물 마시기" }).getByRole("button", { name: "삭제" }).click();
  await expect(page.getByRole("status")).toContainText("지난 기록은 그대로");
  await expect.poll(async () => (await stored(page)).habits[0].active).toBe(false);
  await manager.locator(".data-row", { hasText: "오늘 만든 것" }).getByRole("button", { name: "삭제" }).click();
  await expect.poll(async () => (await stored(page)).habits.length).toBe(2);
  await page.getByRole("button", { name: "오늘", exact: true }).click();
  await expect(list).toHaveCount(0);
  await page.getByRole("button", { name: "이전 달" }).click();
  await expect(list).toHaveText([/물 마시기/, /일기/]);
  await page.goto("/");
  await expect(page.locator(".today-habits .habit")).toHaveCount(0);
});
