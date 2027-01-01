import { expect, test, type Page } from "@playwright/test";

const fixture = "http://127.0.0.1:54329";
const email = "dashboard-layout@example.test";
const password = "Test-password-123!";
const rows = [
  ["weekly-card", "tasks-card"],
  ["today-habits", "open-tasks", "goals-card"],
];

test.beforeEach(async ({ page, request }) => {
  await request.post(`${fixture}/__test/reset`);
  await request.post(`${fixture}/auth/v1/signup`, { data: { email, password } });
  const mail = await (await request.get(`${fixture}/__test/mail?email=${email}`)).json();
  await page.goto(`/auth/confirm?type=signup&token_hash=${mail.token_hash}`);
  await expect(page).toHaveURL("/");
});

async function alignedRows(page: Page) {
  for (const row of rows) {
    await expect(page.locator(`.${row[0]}`)).toBeVisible();
    const reference = await page.locator(`.${row[0]}`).boundingBox();
    expect(reference).not.toBeNull();
    for (const name of row.slice(1)) {
      await expect(page.locator(`.${name}`)).toBeVisible();
      const bounds = await page.locator(`.${name}`).boundingBox();
      expect(bounds).not.toBeNull();
      expect(Math.abs(bounds!.y - reference!.y), `${name} top`).toBeLessThan(1);
      expect(Math.abs(bounds!.y + bounds!.height - reference!.y - reference!.height), `${name} bottom`).toBeLessThan(1);
    }
  }
}

async function heights(page: Page) {
  // The notes row, last, is as tall as its notes.
  return page.locator(".dashboard-row").evaluateAll((elements) => elements.slice(0, 2).map((element) => element.getBoundingClientRect().height));
}

test("desktop rows follow their reference cards with empty and overflowing content", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop");
  test.setTimeout(180_000);
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await alignedRows(page);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const session = await (await request.post(`${fixture}/auth/v1/token?grant_type=password`, { data: { email, password } })).json();
  const headers = { Authorization: `Bearer ${session.access_token}` };
  const seed = async (table: string, items: Record<string, unknown>[]) => {
    const response = await request.post(`${fixture}/rest/v1/${table}`, { headers, data: items.map((item) => ({ user_id: session.user.id, ...item })) });
    expect(response.ok()).toBeTruthy();
  };
  await seed("goals", [{ title: "첫 목표", target_date: "2099-01-01" }]); // The examples and first steps of a new account are gone from here on.
  await seed("habits", Array.from({ length: 6 }, (_, i) => ({ title: `습관 ${i}` })));
  await page.reload();
  await alignedRows(page);
  const referenceHeights = await heights(page);
  await seed("tasks", Array.from({ length: 8 }, (_, i) => ({ title: `작업 ${i}`, due_date: "2099-01-01" })));
  await seed("tasks", Array.from({ length: 25 }, (_, i) => ({ title: `지난 작업 ${i}`, due_date: "2020-01-01" })));
  await seed("goals", Array.from({ length: 12 }, (_, i) => ({ title: `장기 목표 ${i}`, target_date: "2099-01-01" })));
  await seed("notes", Array.from({ length: 5 }, (_, i) => ({ title: `노트 ${i}` })));
  await page.reload();
  await alignedRows(page);
  expect(await heights(page)).toEqual(referenceHeights);
  for (const selector of [".open-tasks .task-list", ".goal-list"]) {
    const scroll = await page.locator(selector).evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      return { height: element.clientHeight, total: element.scrollHeight, top: element.scrollTop };
    });
    expect(scroll.total, selector).toBeGreaterThan(scroll.height);
    expect(scroll.top, selector).toBeGreaterThan(0);
  }
  for (const width of [1280, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await alignedRows(page);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator(".open-tasks .task-check").first().click();
  await expect(page.locator(".open-tasks .task-check").first()).toHaveAttribute("aria-pressed", "true");
  await page.locator(".today-habits .habit").first().click();
  await expect(page.locator(".today-habits .habit").first()).toHaveAttribute("aria-pressed", "true");
  await alignedRows(page);
  expect(await heights(page)).toEqual(referenceHeights);
  const data = await (await request.get(`${fixture}/__test/data`)).json();
  expect(data.tasks.filter((task: { status: string }) => task.status === "done")).toHaveLength(1);
  expect(data.habit_records[0].completed).toBe(true);
  await page.screenshot({ path: "test-results/dashboard-aligned-desktop.png", fullPage: true });
  await page.getByRole("button", { name: "월간", exact: true }).click();
  await expect(page.locator(".month-grid")).toBeVisible();
  await alignedRows(page);
  expect((await heights(page)).slice(1)).toEqual(referenceHeights.slice(1));
  await page.getByRole("button", { name: "주간", exact: true }).click();
  await expect(page.locator(".week-grid")).toBeVisible();
  await alignedRows(page);
});

test("tablet and mobile keep their existing placement and content-sized cards", async ({ page }, info) => {
  const widths = info.project.name === "desktop" ? [768, 844, 1024, 1279] : [320, 375, 430, 767];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await page.locator(".tasks-card").evaluate((element) => getComputedStyle(element).contain)).toBe("none");
    if (width < 768) {
      const calendar = await page.locator(".weekly-card").boundingBox();
      const tasks = await page.locator(".tasks-card").boundingBox();
      const habits = await page.locator(".today-habits").boundingBox();
      const goals = await page.locator(".open-tasks").boundingBox();
      // The default character theme puts the week first, then tasks and habits.
      expect(tasks!.y).toBeGreaterThanOrEqual(calendar!.y + calendar!.height);
      expect(habits!.y).toBeGreaterThanOrEqual(tasks!.y + tasks!.height);
      expect(goals!.y).toBeGreaterThanOrEqual(habits!.y + habits!.height);
      // The calendar lines up with the others, also on narrow phones.
      expect([calendar!.x, calendar!.width]).toEqual([tasks!.x, tasks!.width]);
      expect(await page.locator(".weekly-card").evaluate((element) => getComputedStyle(element).borderRadius)).toBe(await page.locator(".tasks-card").evaluate((element) => getComputedStyle(element).borderRadius));
      await expect(page.locator(".notes-card")).toBeHidden();
    } else {
      const tasks = await page.locator(".tasks-card").boundingBox();
      const daily = await page.locator(".open-tasks").boundingBox();
      const calendar = await page.locator(".weekly-card").boundingBox();
      expect(tasks!.y).toBe(daily!.y);
      // The day card follows the calendar that decides which day it lists.
      expect(tasks!.y).toBeGreaterThanOrEqual(calendar!.y + calendar!.height);
    }
  }
  await page.screenshot({ path: `test-results/dashboard-aligned-${info.project.name}-responsive.png`, fullPage: true });
});
