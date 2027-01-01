import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const fixture = "http://127.0.0.1:54329";
const email = "themes@example.test";
const password = "Test-password-123!";
const day = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offset * 86_400_000));

async function signIn(page: Page, request: APIRequestContext) {
  await request.post(`${fixture}/__test/reset`);
  const account = await (await request.post(`${fixture}/auth/v1/signup`, { data: { email, password } })).json();
  await page.goto(`/auth/confirm?type=signup&token_hash=${account.id}`);
  await expect(page).toHaveURL("/");
  const session = await (await request.post(`${fixture}/auth/v1/token?grant_type=password`, { data: { email, password } })).json();
  return async (table: string, items: Record<string, unknown>[]) => {
    const response = await request.post(`${fixture}/rest/v1/${table}`, { headers: { Authorization: `Bearer ${session.access_token}` }, data: items.map((item) => ({ user_id: session.user.id, ...item })) });
    expect(response.ok()).toBeTruthy();
  };
}

test("character themes draw the dashboard, survive a reload and hand over to dark mode", async ({ page, request }, info) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => { if (response.url().includes("/assets/themes/") && response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
  const seed = await signIn(page, request);
  await seed("events", [
    { title: "송년회", event_date: day(0), start_time: "19:00", category: "개인" },
    { title: "오사카 여행", event_date: day(13), end_date: day(18), category: "개인" },
  ]);
  await seed("tasks", [
    { title: "과제 자료 찾기", due_date: day(4), status: "todo", priority: "medium", category: "학습" },
    { title: "컴활 기출 1회 풀기", due_date: day(0), status: "todo", priority: "high", category: "개인" },
  ]);
  await seed("habits", ["물", "운동", "영어", "독서", "일찍 자기"].map((title) => ({ title })));

  // A new visitor starts with the cloud theme.
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-character", "cloud");
  await expect(page.locator(".intro-summary")).toHaveText("저녁에 송년회가 있어요.할 일은 2개 남았어요.");
  await expect(page.locator(".calendar-detail-item.upcoming")).toContainText("오사카 여행");
  await expect(page.locator(".mascot-body")).toBeVisible();

  for (const [id, name] of [["bunny", "토끼"], ["frog", "개구리"], ["cloud", "구름"]]) {
    await page.goto("/settings");
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-character", id);
    await expect(page.locator(".mascot-body")).toBeVisible();
    const habit = page.locator(".today-habits .habit").first();
    if (await habit.getAttribute("aria-pressed") === "false") await habit.click();
    await expect(habit).toHaveAttribute("aria-pressed", "true");
    expect(await habit.locator(".habit-icon").evaluate((element) => getComputedStyle(element).backgroundImage)).toContain(`/${id}/stamp-on.svg`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.evaluate(() => document.fonts.ready);
    // The text never runs under the character.
    const text = await page.locator(".intro-summary span").first().evaluate((element) => { const range = document.createRange(); range.selectNodeContents(element); return range.getBoundingClientRect().right; });
    expect(text).toBeLessThanOrEqual(await page.locator(".mascot-body").evaluate((element) => element.getBoundingClientRect().x) + 4);
    await page.screenshot({ path: `test-results/theme-${info.project.name}-${id}.png`, fullPage: true });
  }

  await page.goto("/settings");
  await page.getByRole("button", { name: "다크", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).not.toHaveAttribute("data-character", /.*/);
  await page.goto("/");
  await expect(page.locator(".mascot-body")).toBeHidden();
  if (info.project.name === "desktop") {
    await page.getByRole("button", { name: "밝은 테마로 전환" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-character", "cloud");
  }
  expect(errors).toEqual([]);
});
