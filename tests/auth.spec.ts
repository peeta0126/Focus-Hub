import { expect, test, type Page } from "@playwright/test";

const email = "signup@example.test";
const password = "Test-password-123!";
const fixture = "http://127.0.0.1:54329";

async function signup(page: Page, address = email) {
  await page.goto("/signup");
  await page.getByLabel("이메일", { exact: true }).fill(address);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByLabel("비밀번호 확인").fill(password);
  await page.getByRole("checkbox", { name: /만 14세 이상/ }).check();
  await page.getByRole("button", { name: "회원가입", exact: true }).click();
  await page.locator("form").evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); });
  await expect(page.getByRole("status")).toContainText("가입 요청을 접수했습니다");
}

async function login(page: Page, address = email, secret = password) {
  await page.goto("/login");
  await page.getByLabel("이메일", { exact: true }).fill(address);
  await page.getByLabel("비밀번호", { exact: true }).fill(secret);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page).toHaveURL("/");
}

async function logout(page: Page) {
  await page.goto("/settings"); // The phone dashboard has only an account button, which leads here.
  await page.getByRole("main").getByRole("button", { name: "로그아웃", exact: true }).click();
  await expect(page).toHaveURL("/login");
}

test.beforeEach(async ({ request }) => { await request.post(`${fixture}/__test/reset`); });

test("public routes, protected routes, invalid links, field validation and responsive layout", async ({ page }) => {
  for (const path of ["/", "/notes", "/tasks", "/settings"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/login");
  }
  await page.goto("/reset-password");
  await expect(page).toHaveURL("/forgot-password?error=session");
  await expect(page.locator("form").getByRole("alert")).toContainText("세션");
  for (const path of ["/login", "/signup", "/forgot-password", "/auth/resend"]) {
    await page.goto(path);
    await expect(page).toHaveURL(path);
    await expect(page.locator(".app-shell")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  }
  await page.goto("/auth/confirm?token_hash=bad&type=signup&next=https://example.com");
  await expect(page).toHaveURL("/login?error=confirmation");
  await expect(page.locator("form").getByRole("alert")).toContainText("인증 링크");
  await page.goto("/auth/confirm?code=opened-in-another-browser");
  await expect(page).toHaveURL("/login?confirmed=1");
  await expect(page.getByRole("status")).toContainText("이메일 인증이 끝났어요");
  await page.goto("/auth/confirm?type=recovery&token_hash=expired");
  await expect(page).toHaveURL("/forgot-password?error=session");
  await page.goto("/signup");
  await page.getByRole("button", { name: "회원가입", exact: true }).click();
  await expect(page.getByText("올바른 이메일을 입력해주세요.", { exact: true })).toBeVisible();
  await expect(page.getByLabel("이메일", { exact: true })).toBeFocused();
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByLabel("비밀번호 확인").fill("mismatch");
  await page.getByRole("button", { name: "회원가입", exact: true }).click();
  await expect(page.getByText("비밀번호가 일치하지 않습니다.", { exact: true })).toBeVisible();
});

test("signup → email confirmation → login → save → logout → login; separate accounts and password recovery", async ({ page, request }) => {
  let signupRequests = 0;
  page.on("request", (req) => { if (req.url().includes("/auth/v1/signup")) signupRequests++; });
  await signup(page);
  expect(signupRequests).toBe(1);
  await page.goto("/login");
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("이메일 인증이 필요");
  const { token_hash } = await (await request.get(`${fixture}/__test/mail?email=${email}`)).json();
  await page.goto(`/auth/confirm?token_hash=${token_hash}&type=signup`);
  await expect(page).toHaveURL("/");
  await page.goto("/signup");
  await expect(page).toHaveURL("/");
  await page.goto("/login");
  await expect(page).toHaveURL("/");
  await logout(page);
  await login(page);
  await page.goto("/notes");
  await expect(page.getByText("새 노트를 작성해보세요.")).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "＋ 새 노트", exact: true }).click();
  await page.getByLabel("제목", { exact: true }).fill("내 계정의 테스트 노트");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByText("노트를 저장했습니다.")).toBeVisible();
  await logout(page);
  await login(page);
  await page.goto("/notes");
  await expect(page.getByLabel("제목", { exact: true })).toHaveValue("내 계정의 테스트 노트");
  await logout(page);
  await signup(page, "second@example.test");
  const second = await (await request.get(`${fixture}/__test/mail?email=second@example.test`)).json();
  await page.goto(`/auth/confirm?type=signup&token_hash=${second.token_hash}`);
  await page.goto("/notes");
  await expect(page.getByText("새 노트를 작성해보세요.")).toBeVisible();
  await expect(page.getByText("내 계정의 테스트 노트")).toHaveCount(0);
  await logout(page);
  await page.goto("/auth/resend");
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await page.getByRole("button", { name: "인증 메일 재전송", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("새 인증 메일");
  await expect(page.getByRole("button", { name: /초 후 다시 전송/ })).toBeDisabled();
  await page.goto("/forgot-password");
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await page.getByRole("button", { name: "재설정 메일 보내기", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("재설정 메일");
  await page.goto(`/auth/confirm?token_hash=${token_hash}&type=recovery`);
  await expect(page).toHaveURL("/reset-password");
  await page.getByLabel("새 비밀번호", { exact: true }).fill("Changed-password-456!");
  await page.getByLabel("비밀번호 확인").fill("Changed-password-456!");
  await page.getByRole("button", { name: "비밀번호 변경", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("비밀번호를 변경했습니다");
  await page.getByRole("link", { name: "대시보드로 이동" }).click();
  await logout(page);
  await login(page, email, "Changed-password-456!");
  await page.goto("/notes");
  await expect(page.getByLabel("제목", { exact: true })).toHaveValue("내 계정의 테스트 노트");
});

test("provider rate limits and network failures leave the form usable", async ({ page }) => {
  await page.route(`${fixture}/auth/v1/signup**`, (route) => route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ code: "over_email_send_rate_limit", msg: "Rate limited" }) }));
  await page.goto("/signup");
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByLabel("비밀번호 확인").fill(password);
  await page.getByRole("checkbox", { name: /만 14세 이상/ }).check();
  await page.getByRole("button", { name: "회원가입", exact: true }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("요청이 너무 많습니다");
  await expect(page.getByRole("button", { name: "회원가입", exact: true })).toBeEnabled();
  await page.unroute(`${fixture}/auth/v1/signup**`);
  await page.route(`${fixture}/auth/v1/signup**`, (route) => route.abort());
  await page.getByRole("button", { name: "회원가입", exact: true }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText(/연결|네트워크/);
  await expect(page.getByRole("button", { name: "회원가입", exact: true })).toBeEnabled();
});

test("pages verify the token without asking the Auth server and reject a forged one", async ({ page, request }) => {
  const account = await (await request.post(`${fixture}/auth/v1/signup`, { data: { email, password } })).json();
  await request.post(`${fixture}/auth/v1/verify`, { data: { token_hash: account.id, type: "signup" } });
  await login(page);

  // page.request sends the session cookies but runs no browser code, so only server-side lookups are counted.
  const lookups = async () => (await (await request.get(`${fixture}/__test/user-lookups`)).json()).count;
  await page.goto("/more");
  await page.waitForLoadState("networkidle");
  const before = await lookups();
  for (const path of ["/", "/tasks"]) {
    const response = await page.request.get(path);
    expect(response.ok()).toBeTruthy();
    expect(new URL(response.url()).pathname).toBe(path);
  }
  expect(await lookups()).toBe(before);

  // Same token with another user id inside: the signature no longer matches.
  const cookies = await page.context().cookies();
  const cookie = cookies.find((item) => item.name.endsWith("-auth-token"))!;
  const session = JSON.parse(Buffer.from(cookie.value.replace("base64-", ""), "base64url").toString());
  const [header, payload, signature] = session.access_token.split(".");
  const claims = { ...JSON.parse(Buffer.from(payload, "base64url").toString()), sub: "00000000-0000-4000-8000-000000000000" };
  session.access_token = [header, Buffer.from(JSON.stringify(claims)).toString("base64url"), signature].join(".");
  await page.context().addCookies([{ ...cookie, value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}` }]);
  for (const path of ["/", "/tasks"]) {
    expect(new URL((await page.request.get(path)).url()).pathname).toBe("/login");
  }
});

test("the privacy policy opens without signing in, and signing up needs the box ticked", async ({ page }) => {
  let signupRequests = 0;
  page.on("request", (req) => { if (req.url().includes("/auth/v1/signup")) signupRequests++; });
  await page.goto("/signup");
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByLabel("비밀번호 확인").fill(password);
  await page.getByRole("button", { name: "회원가입", exact: true }).click();
  await expect(page.getByText("확인하고 체크해주세요.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /만 14세 이상/ })).toBeFocused();
  expect(signupRequests).toBe(0);
  await page.getByRole("link", { name: "개인정보 처리방침 보기" }).click();
  await expect(page).toHaveURL("/privacy");
  await expect(page.getByRole("heading", { level: 1, name: "개인정보 처리방침" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
});

test("deleting the account needs the password and removes only that person's records", async ({ page, request }) => {
  const join = async (address: string) => {
    const account = await (await request.post(`${fixture}/auth/v1/signup`, { data: { email: address, password } })).json();
    const session = await (await request.post(`${fixture}/auth/v1/verify`, { data: { token_hash: account.id, type: "signup" } })).json();
    await request.post(`${fixture}/rest/v1/notes`, { headers: { Authorization: `Bearer ${session.access_token}` }, data: { user_id: account.id, title: address } });
  };
  const notes = async () => (await (await request.get(`${fixture}/__test/data`)).json()).notes.map((note: { title: string }) => note.title);
  await join(email);
  await join("stays@example.test");
  await login(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "회원 탈퇴" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("비밀번호").fill("Wrong-password-123!");
  await dialog.getByRole("button", { name: "모두 지우고 탈퇴" }).click();
  await expect(dialog.getByRole("alert")).toContainText("비밀번호가 맞지 않아요");
  expect(await notes()).toEqual([email, "stays@example.test"]);

  await dialog.getByLabel("비밀번호").fill(password);
  await dialog.getByRole("button", { name: "모두 지우고 탈퇴" }).click();
  await expect(page).toHaveURL("/login?deleted=1");
  await expect(page.getByRole("status")).toContainText("탈퇴가 끝났어요");
  expect(await notes()).toEqual(["stays@example.test"]);
  await page.goto("/notes");
  await expect(page).toHaveURL("/login");
});
