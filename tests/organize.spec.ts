import { expect, test } from "@playwright/test";
import { parseWithRules } from "../src/lib/organize-rules";

const fixture = "http://127.0.0.1:54329";

test("rule-based organizer sorts a pasted list into tasks and events", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "Pure function: one run is enough.");
  // 2026-12-28 is a Monday.
  const items = parseWithRules([
    "1. 인스타 게시물 올리기",
    "2. 오사카 여행 1/3~1/5",
    "3. 컴활 1급 필기 12/30 오후 2시",
    "4. 내일까지 과제 제출",
    "다음 주 금요일 저녁 7시 회식",
    "ㅋㅋㅋ",
  ].join("\n"), "2026-12-28");

  expect(items).toHaveLength(5);
  expect(items[0]).toMatchObject({ kind: "task", title: "인스타 게시물 올리기", date: null });
  expect(items[1]).toMatchObject({ kind: "event", title: "오사카 여행", date: "2027-01-03", endDate: "2027-01-05", category: "여행" });
  expect(items[2]).toMatchObject({ kind: "event", title: "컴활 1급 필기", date: "2026-12-30", startTime: "14:00", category: "시험" });
  expect(items[3]).toMatchObject({ kind: "task", title: "과제 제출", date: "2026-12-29", category: "과제" });
  expect(items[4]).toMatchObject({ kind: "event", title: "회식", date: "2027-01-08", startTime: "19:00" });
});

test("rule-based organizer reads weekday ranges and deadlines", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "Pure function: one run is enough.");
  const items = parseWithRules("이번주 금요일부터 일요일까지 강원도 시댁감\n이번주 일요일까지 컴활 시험 알아보기", "2026-12-28");
  expect(items).toHaveLength(2);
  expect(items[0]).toMatchObject({ kind: "event", title: "강원도 시댁감", date: "2027-01-01", endDate: "2027-01-03" });
  expect(items[1]).toMatchObject({ kind: "task", title: "컴활 시험 알아보기", date: "2027-01-03", endDate: null, category: "시험" });
  // A range may run into the next week.
  expect(parseWithRules("금요일부터 월요일까지 캠프", "2026-12-28")[0]).toMatchObject({ date: "2027-01-01", endDate: "2027-01-04" });
});

test("a plain sentence is registered right away and can be undone", async ({ page, request }) => {
  await request.post(`${fixture}/__test/reset`);
  await request.post(`${fixture}/auth/v1/signup`, { data: { email: "smart@example.test", password: "Test-password-123!" } });
  const mail = await (await request.get(`${fixture}/__test/mail?email=smart@example.test`)).json();
  await page.goto(`/auth/confirm?type=signup&token_hash=${mail.token_hash}`);
  await expect(page).toHaveURL("/");
  // Stands in for the AI answer; tests never call OpenAI.
  const common = { group: "", suggested: false, startTime: null, endTime: null, priority: "medium", memo: "" };
  await page.route("**/api/organize", (route) => route.fulfill({ json: { source: "ai", items: [
    { ...common, kind: "event", title: "강원도 시댁 방문", date: "2027-01-01", endDate: "2027-01-03", category: "일정" },
  ] } }));

  const input = page.getByLabel("일정이나 할 일을 편하게 적기");
  await input.fill("이번주 금요일부터 일요일까지 강원도 시댁감");
  await input.press("Enter");
  const toast = page.locator(".toast");
  await expect(toast).toContainText("일정 등록: 강원도 시댁 방문 (1/1~1/3)");
  await expect(input).toHaveValue("");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const events = async () => (await (await request.get(`${fixture}/__test/data`)).json()).events;
  expect(await events()).toMatchObject([{ title: "강원도 시댁 방문", event_date: "2027-01-01", end_date: "2027-01-03" }]);

  await toast.getByRole("button", { name: "되돌리기" }).click();
  await expect(toast).toContainText("등록을 되돌렸어요");
  expect(await events()).toHaveLength(0);
});

test("web search is off by default, always reviewed, and off again after registering", async ({ page, request }) => {
  await request.post(`${fixture}/__test/reset`);
  await request.post(`${fixture}/auth/v1/signup`, { data: { email: "search@example.test", password: "Test-password-123!" } });
  const mail = await (await request.get(`${fixture}/__test/mail?email=search@example.test`)).json();
  await page.goto(`/auth/confirm?type=signup&token_hash=${mail.token_hash}`);
  await expect(page).toHaveURL("/");
  // Stands in for the AI answers; tests never call OpenAI.
  const sent: boolean[] = [];
  let found = false;
  await page.route("**/api/organize", (route) => {
    sent.push(route.request().postDataJSON().search);
    return route.fulfill({ json: { source: "search", notice: found ? "인터넷에서 찾은 내용이에요." : "2027년 일정이 아직 공지되지 않았어요.", items: found ? [
      { kind: "event", title: "AICE 접수", group: "", suggested: false, date: "2027-02-01", endDate: "2027-02-12", startTime: null, endTime: null, category: "시험", priority: "medium", memo: "출처: https://example.com/schedule" },
    ] : [] } });
  });

  const input = page.getByLabel("일정이나 할 일을 편하게 적기");
  const toggle = page.getByRole("button", { name: "인터넷 검색" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await input.fill("aice 신청기간 찾아서 등록해줘");
  await input.press("Enter");
  // Nothing found: say so, keep the text, save nothing.
  await expect(page.getByText("2027년 일정이 아직 공지되지 않았어요.")).toBeVisible();
  await expect(input).toHaveValue("aice 신청기간 찾아서 등록해줘");

  found = true;
  await page.getByRole("button", { name: "찾기", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("link", { name: /출처 열기/ })).toHaveAttribute("href", "https://example.com/schedule");
  const events = async () => (await (await request.get(`${fixture}/__test/data`)).json()).events;
  expect(await events()).toHaveLength(0);
  await dialog.getByRole("button", { name: "1개 등록" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await events()).toMatchObject([{ title: "AICE 접수", event_date: "2027-02-01", end_date: "2027-02-12", description: "출처: https://example.com/schedule" }]);
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect(sent).toEqual([true, true]);
});

test("rule-based organizer keeps sub-items under their heading", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "Pure function: one run is enough.");
  const items = parseWithRules([
    "1. 인스타",
    "- ai, 기술 관련 글, 릴스로 변경",
    "- 3일에 한번 업로드",
    "3. 별빛타로",
    "- 결제 시스템 구축",
    "5. 컴활 자격증",
  ].join("\n"), "2026-12-28");

  expect(items.map(({ group, title }) => [group, title])).toEqual([
    ["인스타", "ai, 기술 관련 글, 릴스로 변경"],
    ["인스타", "3일에 한번 업로드"],
    ["별빛타로", "결제 시스템 구축"],
    ["", "컴활 자격증"],
  ]);
  expect(items.every((item) => item.kind === "task" && !item.suggested)).toBe(true);
  expect(items[3].category).toBe("시험");
});

test("rule-based organizer shortens long lines and keeps the rest in the memo", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "Pure function: one run is enough.");
  const line = "focus hub AI 정리칸 해서 대충 복사 붙여넣기 하면 일정, 할일, 캘린더 등 정리 해주는 시스템";
  const [item] = parseWithRules(`4. ${line}`, "2026-12-28");
  expect(item.title).toBe("focus hub AI 정리칸");
  expect(item.memo).toBe(line);
});

test("grouped tasks fold into one section on the task card", async ({ page, request }) => {
  await request.post(`${fixture}/__test/reset`);
  const email = "grouped@example.test";
  const password = "Test-password-123!";
  await request.post(`${fixture}/auth/v1/signup`, { data: { email, password } });
  const mail = await (await request.get(`${fixture}/__test/mail?email=${email}`)).json();
  await page.goto(`/auth/confirm?type=signup&token_hash=${mail.token_hash}`);
  await expect(page).toHaveURL("/");
  const session = await (await request.post(`${fixture}/auth/v1/token?grant_type=password`, { data: { email, password } })).json();
  const titles = ["별빛타로 · 결제 시스템 구축", "별빛타로 · 회원가입 구축", "별빛타로 · 이미지 변경", "컴활 자격증 취득하기"];
  await request.post(`${fixture}/rest/v1/tasks`, { headers: { Authorization: `Bearer ${session.access_token}` }, data: titles.map((title) => ({ user_id: session.user.id, title, due_date: "2099-01-01" })) });
  await page.reload();

  const tasks = page.locator(".tasks-card");
  const head = tasks.getByRole("button", { name: /별빛타로/ });
  await expect(head).toHaveAttribute("aria-expanded", "false");
  await expect(head).toContainText("3개 남음");
  await expect(tasks.getByText("컴활 자격증 취득하기")).toBeVisible();
  await expect(tasks.getByText("결제 시스템 구축")).toHaveCount(0);
  await head.click();
  await expect(tasks.getByText("결제 시스템 구축", { exact: true })).toBeVisible();
});

test("rule-based organizer keeps a pasted notice as one note", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "Pure function: one run is enough.");
  const notice = [
    "청년정장 대여 안내문",
    "반납 시 대여 했던 상태 그대로 포장하여 반납 부탁드립니다.",
    "추가 대여일 연장은 최대 3일이며, 연장 원할 시 반납 일 이전 미리 연락 바랍니다.",
    "(하루 연장 비용: 단품 5,000원 2품목 이상 10,000원)",
    "개인세탁 절대 금지",
    "만족도 조사 참여 부탁드립니다. 설문 링크 https://example.com/survey",
  ].join("\n");
  const items = parseWithRules(notice, "2026-12-28");

  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({ kind: "note", title: "청년정장 대여 안내문", suggested: true, date: null });
  expect(items[0].memo).toContain("https://example.com/survey");
});

test("pasted text is previewed and registered from the dashboard", async ({ page, request }) => {
  await request.post(`${fixture}/__test/reset`);
  await request.post(`${fixture}/auth/v1/signup`, { data: { email: "organize@example.test", password: "Test-password-123!" } });
  const mail = await (await request.get(`${fixture}/__test/mail?email=organize@example.test`)).json();
  await page.goto(`/auth/confirm?type=signup&token_hash=${mail.token_hash}`);
  await expect(page).toHaveURL("/");

  const input = page.getByLabel("일정이나 할 일을 편하게 적기");
  await input.fill("1. 인스타 게시물 올리기\n2. 오사카 여행 1/3~1/5\nㅋㅋㅋ");
  await input.press("Enter");
  const dialog = page.getByRole("dialog");

  // No AI key in tests, so the free parser answers and says so.
  await expect(dialog.getByText("기본 규칙으로 정리했어요.")).toBeVisible();
  await expect(dialog.locator(".organize-item")).toHaveCount(2);
  await expect(dialog.getByLabel("1번 항목 제목")).toHaveValue("인스타 게시물 올리기");
  await dialog.getByLabel("1번 항목 제목").fill("인스타 릴스 올리기");
  await dialog.getByRole("button", { name: "2개 등록" }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".toast")).toContainText("2개를 등록했어요");
  await expect(input).toHaveValue("");
  await expect(page.locator(".tasks-card").getByText("인스타 릴스 올리기")).toBeVisible();
  const data = await (await request.get(`${fixture}/__test/data`)).json();
  expect(data.tasks.map((task: { title: string }) => task.title)).toEqual(["인스타 릴스 올리기"]);
  const trip = data.events.filter((event: { source_task_id: string | null }) => !event.source_task_id);
  expect(trip).toHaveLength(1);
  expect(trip[0].title).toBe("오사카 여행");
  expect(trip[0].end_date > trip[0].event_date).toBe(true);
});
