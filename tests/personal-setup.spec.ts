import { expect, test } from "@playwright/test";
import { daysLeftLabel } from "../src/lib/goals";

const fixture = "http://127.0.0.1:54329";
const email = "personal-setup@example.test";
const password = "Test-password-123!";
const day = (offset = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offset * 86_400_000));

let seed: (table: string, items: Record<string, unknown>[]) => Promise<void>;
let read: () => Promise<Record<string, Record<string, unknown>[]>>;

test.beforeEach(async ({ page, request }) => {
  await request.post(`${fixture}/__test/reset`);
  await request.post(`${fixture}/auth/v1/signup`, { data: { email, password } });
  const mail = await (await request.get(`${fixture}/__test/mail?email=${email}`)).json();
  await page.goto(`/auth/confirm?type=signup&token_hash=${mail.token_hash}`);
  await expect(page).toHaveURL("/");
  const session = await (await request.post(`${fixture}/auth/v1/token?grant_type=password`, { data: { email, password } })).json();
  seed = async (table, items) => {
    const response = await request.post(`${fixture}/rest/v1/${table}`, { headers: { Authorization: `Bearer ${session.access_token}` }, data: items.map((item) => ({ user_id: session.user.id, ...item })) });
    expect(response.ok()).toBeTruthy();
  };
  read = async () => (await request.get(`${fixture}/__test/data`)).json();
});

test("categories are added, colored and renamed, and the color marks the calendar", async ({ page }) => {
  await seed("events", [{ title: "헬스장", event_date: day(), category: "개인" }]);
  await page.reload();
  await page.getByRole("button", { name: "카테고리 편집" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "+ 카테고리 추가" }).click();
  await dialog.getByPlaceholder("카테고리 이름 입력").last().fill("가족");
  await dialog.getByRole("button", { name: "가족 색 바꾸기" }).click();
  await dialog.getByRole("button", { name: "빨강", exact: true }).click();
  await dialog.locator('input[value="개인"]').fill("운동");
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await read()).events[0].category).toBe("운동");

  const block = page.locator(".week-grid .event-block", { hasText: "헬스장" });
  await expect(block).toHaveAttribute("data-hl", "green");
  await page.getByRole("button", { name: "+ 이 날에 일정 추가" }).click();
  await dialog.getByLabel("일정 이름").fill("가족 모임");
  await dialog.getByRole("radio", { name: "가족" }).check();
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  const family = page.locator(".week-grid .event-block", { hasText: "가족 모임" });
  await expect(family).toHaveAttribute("data-hl", "red");
  expect(await family.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(await block.evaluate((element) => getComputedStyle(element).backgroundColor));
  await page.reload();
  await expect(family).toHaveAttribute("data-hl", "red");
});

test("library items are set up by the person and keep their own records", async ({ page }, info) => {
  await seed("resources", [{ title: "원래 자료", url: "https://example.com", category: "문서" }]);
  await page.goto(info.project.name === "mobile" ? "/more" : "/");
  const edit = page.getByRole("button", { name: /라이브러리 편집/ }).filter({ visible: true }).first();
  const dialog = page.getByRole("dialog");
  await edit.click();
  await dialog.getByRole("button", { name: "+ 새 항목 추가" }).click();
  await dialog.getByPlaceholder("항목 이름 입력").last().fill("읽은 책");
  await dialog.getByRole("button", { name: "CS 학습 메뉴에서 빼기" }).click();
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("link", { name: "CS 학습" }).filter({ visible: true })).toHaveCount(0);
  await page.getByRole("link", { name: /읽은 책/ }).filter({ visible: true }).first().click();
  await expect(page.getByRole("heading", { name: "읽은 책" })).toBeVisible();
  await page.locator(".toolbar").getByRole("button").click();
  await dialog.getByLabel("제목").fill("어린 왕자");
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByText("어린 왕자")).toBeVisible();
  await page.goto("/resources");
  await expect(page.getByText("원래 자료")).toBeVisible();
  await expect(page.getByText("어린 왕자")).toHaveCount(0);

  await page.goto(info.project.name === "mobile" ? "/more" : "/");
  await edit.click();
  await dialog.getByRole("button", { name: "읽은 책 삭제" }).click();
  page.once("dialog", (confirm) => confirm.accept());
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect((await read()).resources.map((row) => row.title)).toEqual(["원래 자료"]);
});

test("the day card lists what was done and not done; open tasks gather every date", async ({ page }, info) => {
  await seed("tasks", [
    { title: "지난 일", due_date: day(-40), status: "todo" },
    { title: "끝낸 일", due_date: day(), status: "done" },
    { title: "남은 일", due_date: day(), status: "todo" },
  ]);
  await page.reload();
  const card = page.locator(".tasks-card");
  const open = page.locator(".open-tasks");
  await expect(card.locator(".task-row")).toHaveCount(2);
  const finished = card.locator(".task-row", { hasText: "끝낸 일" }).locator("strong");
  await expect(finished).toHaveCSS("text-decoration-line", "line-through");
  await expect(open.locator(".task-row")).toHaveCount(2);
  await expect(open).toContainText("지난 일");
  await card.getByRole("button", { name: "남은 일 완료 처리" }).click();
  await expect(card.locator(".card-meta")).toHaveText("할 일 2개 중 2개 완료");
  await expect(open.locator(".task-row", { hasText: "남은 일" })).toHaveClass(/done/);
  await expect.poll(async () => (await read()).tasks.every((task) => task.title === "지난 일" || task.status === "done")).toBe(true);

  // Another day: its own list, and what is typed there lands on that day.
  await page.getByRole("button", { name: "월간", exact: true }).click();
  const other = page.locator(".month-day:not(.today):not(.outside)").first();
  const date = (await other.getAttribute("aria-label"))!.slice(0, 10);
  await other.click();
  await expect(card.locator(".task-row")).toHaveCount(0);
  await card.getByLabel("새 할 일 제목").fill("그날 할 일");
  await card.getByLabel("새 할 일 제목").press("Enter");
  await expect(card.locator(".task-row", { hasText: "그날 할 일" })).toBeVisible();
  expect((await read()).tasks.find((task) => task.title === "그날 할 일")?.due_date).toBe(date);

  for (const name of ["빠른 추가", "일정 계획하기"]) await expect(page.getByText(name)).toHaveCount(0);
  if (info.project.name === "desktop") {
    // The drawn checkbox must not slip behind the card when hovered.
    const check = card.locator(".task-check").first();
    await check.hover();
    expect(await check.evaluate((element) => getComputedStyle(element).isolation)).toBe("isolate");
  }
});

test("a goal is reached step by step, and its steps are tasks", async ({ page }) => {
  await page.goto("/goals");
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "＋ 새 목표" }).click();
  await dialog.getByLabel("목표 이름").fill("컴활 1급 따기");
  await dialog.getByLabel(/언제까지/).fill(day(90));
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  const goal = page.getByRole("article", { name: "컴활 1급 따기" });
  await expect(goal).toContainText("90일 남음");
  for (const [title, offset] of [["필기 접수", 0], ["기출 풀기", 1]] as const) {
    await goal.getByLabel("컴활 1급 따기 새 단계", { exact: true }).fill(title);
    await goal.getByLabel("컴활 1급 따기 새 단계 날짜").fill(day(offset));
    await goal.getByRole("button", { name: "추가", exact: true }).click();
    await expect(goal.locator(".task-row", { hasText: title })).toBeVisible();
  }
  const data = await read();
  expect(data.tasks.map((task) => task.goal_id)).toEqual([data.goals[0].id, data.goals[0].id]);
  expect(data.events).toHaveLength(2);

  // Checking the step on the dashboard moves the goal on.
  await page.goto("/");
  const card = page.locator(".goals-card");
  await expect(card.locator(".goal-next")).toContainText("필기 접수");
  await page.locator(".tasks-card").getByRole("button", { name: "필기 접수 완료 처리" }).click();
  await expect(card.locator(".goal-next")).toContainText("기출 풀기");
  await expect(card.getByRole("img", { name: "2개 중 1개 완료" })).toBeVisible();

  await page.goto("/goals");
  await expect(goal.locator(".goal-fill")).toContainText("1 / 2");
  await goal.getByRole("button", { name: "기출 풀기 완료 처리" }).click();
  await goal.getByRole("button", { name: "목표 완료하기" }).click();
  await page.getByText("이룬 목표 1개").click();
  await expect(goal.getByRole("button", { name: "다시 시작하기" })).toBeVisible();
  page.once("dialog", (confirm) => confirm.accept());
  await goal.getByRole("button", { name: "컴활 1급 따기 삭제", exact: true }).click();
  await expect(goal).toHaveCount(0);
  const after = await read();
  expect(after.goals).toHaveLength(0);
  expect(after.tasks).toHaveLength(2);
});

test("goals can still be named while the database has no place for steps", async ({ page }) => {
  await seed("goals", [{ title: "기존 목표", target_date: day(3) }]);
  await page.route(`${fixture}/rest/v1/tasks**`, (route) => route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ code: "42703", message: "column tasks.goal_id does not exist" }) }));
  await page.goto("/goals");
  await expect(page.getByRole("article", { name: "기존 목표" })).toContainText("3일 남음");
  await expect(page.getByText("단계를 저장할 준비가 아직")).toBeVisible();
  await expect(page.getByLabel(/새 단계/)).toHaveCount(0);
});

test("habit days fill up with what was done", async ({ page }) => {
  await seed("habits", ["물", "운동", "영어", "독서"].map((title) => ({ title })));
  const habits = (await read()).habits;
  await seed("habit_records", [{ habit_id: habits[0].id, date: day(), completed: true }]);
  await page.goto("/habits");
  const cell = page.locator(".habit-day.today");
  await expect(cell.locator("b")).toHaveText("1/4");
  await expect(cell.locator(".fill-shape")).toHaveAttribute("style", /--empty:\s*75%/);
  await expect(page.locator(".habit-day-detail").getByRole("img", { name: "4개 중 1개 완료" })).toBeVisible();
});

test("old project and journal addresses lead home; days left read naturally", async ({ page }) => {
  for (const path of ["/projects", "/projects/abc", "/journal"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/");
  }
  expect([daysLeftLabel("2027-03-31", "2026-12-31"), daysLeftLabel("2026-12-31", "2026-12-31"), daysLeftLabel("2026-12-30", "2026-12-31"), daysLeftLabel("")]).toEqual(["90일 남음", "오늘까지", "1일 지남", "날짜 없음"]);
});

test("each kind of record asks for its own things, and hidden values survive an edit", async ({ page }) => {
  await seed("habits", [{ title: "물 마시기", icon: "🫗", target_count: 8 }]);
  await seed("tasks", [{ title: "하던 일", due_date: day(), status: "in_progress", priority: "high", description: "적어 둔 메모" }]);
  const dialog = page.getByRole("dialog");
  const save = dialog.getByRole("button", { name: "저장", exact: true });

  await page.goto("/habits");
  await page.getByRole("button", { name: "＋ 새 습관" }).click();
  await expect(dialog.getByLabel("일주일에 몇 번")).toHaveCount(0);
  await dialog.getByLabel("습관 이름").fill("달리기");
  await dialog.getByRole("button", { name: "🏃 고르기" }).click();
  await dialog.getByRole("radio", { name: "매주" }).check();
  await dialog.getByRole("button", { name: "하나 늘리기" }).click();
  await dialog.getByRole("button", { name: "하나 늘리기" }).click();
  await save.click();
  await expect(dialog).toHaveCount(0);
  expect((await read()).habits[1]).toMatchObject({ title: "달리기", icon: "🏃", frequency: "weekly", target_count: 3 });
  await page.locator(".data-row", { hasText: "물 마시기" }).getByRole("button", { name: "수정" }).click();
  await expect(dialog.getByLabel("이모지 직접 입력")).toHaveValue("🫗");
  await dialog.getByLabel("습관 이름").fill("물 여덟 잔");
  await save.click();
  await expect(dialog).toHaveCount(0);
  expect((await read()).habits[0]).toMatchObject({ title: "물 여덟 잔", icon: "🫗", frequency: "daily", target_count: 8 });

  await page.goto("/tasks");
  await page.locator(".task-main", { hasText: "하던 일" }).click();
  await expect(dialog.getByLabel("메모")).toHaveValue("적어 둔 메모");
  await dialog.getByRole("button", { name: "내일" }).click();
  await save.click();
  await expect(dialog).toHaveCount(0);
  expect((await read()).tasks[0]).toMatchObject({ status: "in_progress", priority: "high", description: "적어 둔 메모", due_date: day(1) });

  await page.goto("/resources");
  await page.getByRole("button", { name: "＋ 새 자료" }).click();
  await dialog.getByLabel("자료 이름").fill("문서");
  await dialog.getByLabel("링크").fill("https://example.com");
  await dialog.getByRole("radio", { name: "디자인" }).check();
  await dialog.getByRole("checkbox", { name: /즐겨찾기/ }).check();
  await save.click();
  await expect(dialog).toHaveCount(0);
  expect((await read()).resources[0]).toMatchObject({ category: "디자인", favorite: true });
});
