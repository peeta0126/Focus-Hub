import { expect, test } from "@playwright/test";
import { layoutSpans } from "../src/lib/events";
import type { CalendarEvent } from "../src/lib/types";

const fixture = "http://127.0.0.1:54329";
const email = "dashboard-planning@example.test";
const password = "Test-password-123!";

test.beforeEach(async ({ page, request }) => {
  await request.post(`${fixture}/__test/reset`);
  await request.post(`${fixture}/auth/v1/signup`, { data: { email, password } });
  const mail = await (await request.get(`${fixture}/__test/mail?email=${email}`)).json();
  await page.goto(`/auth/confirm?type=signup&token_hash=${mail.token_hash}`);
  await expect(page).toHaveURL("/");
});

test("tasks are added, edited and deleted from the dashboard", async ({ page, request }, info) => {
  const tasks = page.locator(".tasks-card");
  await tasks.getByLabel("새 할 일 제목").fill("대시보드에서 추가");
  await tasks.getByLabel("새 할 일 제목").press("Enter");
  await expect(tasks.getByText("대시보드에서 추가")).toBeVisible();
  await expect(tasks.getByLabel("새 할 일 제목")).toHaveValue("");

  // The toast stays a compact bar instead of stretching down the screen.
  const toast = page.locator(".toast");
  await expect(toast).toContainText("할 일을 추가했어요");
  expect((await toast.boundingBox())!.height).toBeLessThan(100);

  // Tapping a task opens it; phones have no separate edit and delete buttons.
  await tasks.getByText("대시보드에서 추가").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("제목").fill("수정한 할 일");
  await dialog.getByText("시간, 우선순위, 메모 더 적기").click();
  await dialog.getByRole("radio", { name: "높음" }).check();
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(tasks.getByText("수정한 할 일")).toBeVisible();

  page.once("dialog", (confirm) => confirm.accept());
  if (info.project.name === "mobile") {
    await tasks.getByText("수정한 할 일").click();
    await dialog.getByRole("button", { name: "삭제", exact: true }).click();
  } else await tasks.getByRole("button", { name: "수정한 할 일 삭제" }).click();
  await expect(tasks.getByText("수정한 할 일")).toHaveCount(0);
  const data = await (await request.get(`${fixture}/__test/data`)).json();
  expect(data.tasks).toHaveLength(0);
});

test("a multi-day event is added from the calendar and is drawn once across its days", async ({ page, request }, info) => {
  const calendar = page.locator(".weekly-card");
  const monthly = calendar.getByRole("button", { name: "월간", exact: true });
  // On a slow machine the first click can come before the page listens to it.
  await expect(async () => { await monthly.click(); await expect(monthly).toHaveAttribute("aria-pressed", "true", { timeout: 1000 }); }).toPass();
  await page.locator(".tasks-card").getByRole("button", { name: "+ 이 날에 일정 추가" }).click();
  const dialog = page.getByRole("dialog");
  // Tuesday to Thursday of the week holding the 15th: always one row of the visible month.
  const [year, month] = (await dialog.getByLabel("시작일").inputValue()).split("-").map(Number);
  const tuesday = 15 - new Date(Date.UTC(year, month - 1, 15)).getUTCDay() + 2;
  const iso = (day: number) => new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
  const start = iso(tuesday);
  const end = iso(tuesday + 2);
  await dialog.getByLabel("시작일").fill(start);
  await dialog.getByLabel("일정 이름").fill("3일 여행");
  await dialog.getByLabel("종료일").fill(end);
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".toast")).toContainText("일정을 추가했어요");

  const saved = (await (await request.get(`${fixture}/__test/data`)).json()).events;
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ title: "3일 여행", event_date: start, end_date: end });
  const bar = calendar.locator(".month-grid").getByText("3일 여행");
  await expect(bar).toHaveCount(1);
  const firstDay = calendar.locator(`.month-day[aria-label^="${start}"]`);
  await expect(bar).toBeVisible();
  const cell = (await firstDay.boundingBox())!;
  const bounds = (await bar.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(cell.x);
  expect(bounds.width).toBeGreaterThan(cell.width * 2.8);
  expect(bounds.width).toBeLessThan(cell.width * 3);
  await firstDay.click();

  // The week view names it too, and on a phone a tap on a day's items selects that day.
  await calendar.getByRole("button", { name: "주간", exact: true }).click();
  await expect(calendar.locator(".week-bar", { hasText: "3일 여행" })).toBeVisible();
  if (info.project.name === "mobile") {
    const nextDay = calendar.locator(".day-column").nth(2);
    await nextDay.click({ position: { x: 20, y: 80 } });
    await expect(nextDay.locator(".day-head")).toHaveAttribute("aria-pressed", "true");
  }

  await page.locator(".tasks-card .calendar-detail-item", { hasText: "3일 여행" }).click();
  await expect(page.getByRole("dialog").getByLabel("종료일")).toHaveValue(end);
  page.once("dialog", (confirm) => confirm.accept());
  await page.getByRole("dialog").getByRole("button", { name: "삭제", exact: true }).click();
  await expect(calendar.getByText("3일 여행")).toHaveCount(0);
});

test("multi-day events get one span per week row and never overlap", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "Pure function: one run is enough.");
  const event = (id: string, date: string, endDate?: string): CalendarEvent => ({ id, title: id, date, endDate, startTime: "", endTime: "", category: "일정" });
  const week = (first: number) => Array.from({ length: 7 }, (_, index) => `2026-12-${String(first + index).padStart(2, "0")}`);
  const events = [event("trip", "2026-12-11", "2026-12-14"), event("camp", "2026-12-10", "2026-12-11"), event("single", "2026-12-08")];
  const place = (first: number) => layoutSpans(events, week(first)).map(({ event: { id }, start, end, lane, continuesBefore, continuesAfter }) => ({ id, start, end, lane, continuesBefore, continuesAfter }));
  expect(place(6)).toEqual([
    { id: "camp", start: 4, end: 5, lane: 0, continuesBefore: false, continuesAfter: false },
    { id: "trip", start: 5, end: 6, lane: 1, continuesBefore: false, continuesAfter: true },
  ]);
  expect(place(13)).toEqual([{ id: "trip", start: 0, end: 1, lane: 0, continuesBefore: true, continuesAfter: false }]);
});
