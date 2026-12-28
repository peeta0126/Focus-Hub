# Focus Hub

> 개인 프로젝트 · 2026.10 ~ · Next.js / Supabase

**[배포 사이트](https://focus-hub-6oc2.vercel.app/)**

할 일, 일정, 프로젝트, 목표, 습관, 노트를 한 곳에서 관리하는 개인 생산성 웹앱입니다.

할 일은 투두 앱에, 일정은 캘린더에, 습관은 또 다른 앱에 흩어져 있는 게 불편해서 직접 만들었습니다.
할 일에 날짜를 넣으면 캘린더에 일정으로 들어가고, 프로젝트에 연결하면 진행률이 자동으로 올라가는 식으로 기능끼리 이어지게 만드는 데 집중했습니다.
지금도 제가 매일 쓰고 있어서, 써 보면서 불편한 부분을 계속 고치고 있습니다.

| 대시보드 | 모바일 |
|---|---|
| ![대시보드](screenshots/dashboard.png) | ![모바일](screenshots/mobile.png) |

## 주요 기능

- **할 일 ↔ 캘린더 연결**: 할 일에 마감일을 넣으면 캘린더에 일정이 자동으로 생기고, 할 일을 고치면 일정도 같이 바뀝니다.
- **프로젝트 진행률**: 프로젝트에 연결된 할 일 중 완료한 비율로 진행률을 계산합니다. 프로젝트를 지워도 할 일은 남고 연결만 풀립니다.
- **목표 · 습관**: 장기 목표와 오늘의 목표, 습관 체크와 월간 기록을 관리합니다.
- **노트 · 기록**: 태그와 검색이 되는 노트, 저널, CS 공부 기록을 남길 수 있습니다.
- **대시보드**: 이번 주 일정, 오늘 할 일, 목표·습관 현황, 최근 노트, 날씨를 한 화면에 모았습니다.
- **계정**: 이메일 회원가입·인증, 로그인, 비밀번호 재설정. 사용자마다 자기 데이터만 보이도록 Supabase RLS를 걸었습니다.
- **모바일 · PWA**: 모바일에서는 하단 탭으로 바뀌고, 홈 화면에 앱처럼 설치할 수 있습니다. 다크/라이트 테마를 지원합니다.

## 개발하면서 해결한 문제

### 첫 화면 로딩 개선

Lighthouse로 측정해 보니 로그인 화면인데도 JavaScript를 많이 내려받고 있었습니다.
확인해 보니 로그인 버튼을 누르기 전에는 필요 없는 Supabase SDK와, 로그인 후에만 쓰는 빠른 추가 모달까지 첫 화면에 같이 실려 있었습니다.

- Supabase SDK는 로그인 버튼을 누르는 시점에 불러오도록 바꿨습니다. (`src/components/auth/AuthForm.tsx`)
- 빠른 추가 모달과 저장 로직은 `next/dynamic`으로 분리해서 필요할 때 불러오게 했습니다. (`src/components/layout/AppShell.tsx`)
- 바꾼 뒤에도 빈 입력 검증과 로그인 실패 메시지가 그대로 동작하는지 확인했습니다.

개선 전후로 각각 5번씩 측정한 중앙값입니다.

| 항목 | 개선 전 | 개선 후 | 변화 |
|---|---|---|---|
| LCP | 3.05초 | 2.44초 | 약 20% 단축 |
| 초기 JS 전송량 | 323,800B | 151,713B | 약 53% 감소 |
| Lighthouse 성능 점수 | 94 | 98 | +4 |

### 대시보드와 프로젝트로 이동할 때 느린 문제

목표·습관·노트는 바로 열리는데, 대시보드와 프로젝트로 이동할 때만 회색 로딩 화면이 오래 보였습니다. (2026-12-29)

**원인**

- 응답 헤더(`x-vercel-id`)와 DB 주소를 확인해 보니 서버는 미국 동부(`iad1`), DB는 도쿄(`ap-northeast-1`)에 있었습니다. 두 화면은 서버가 DB에서 데이터를 가져와 만드는 화면이라 이동할 때마다 이 거리를 오갔습니다.
- 같은 요청에서 로그인 확인을 `proxy.ts`와 페이지가 각각 인증 서버에 물어봤습니다. 그래서 차례대로 기다리는 왕복이 대시보드 4번, 프로젝트 3번이었습니다.

**해결**

- 서버 지역을 DB와 같은 도쿄(`hnd1`)로 옮겼습니다. (`vercel.json`)
- 매번 인증 서버에 묻는 `getUser()` 대신, 서버에서 토큰 서명을 직접 검증하는 `getClaims()`를 쓰도록 바꿨습니다. (`src/proxy.ts`, `src/lib/supabase/server.ts`)
- 대신 다른 곳에서 로그아웃시킨 기기도 토큰이 만료될 때까지는 화면이 열릴 수 있습니다. 그래서 비밀번호 재설정과 AI 정리는 계속 인증 서버에 확인합니다.
- 내용을 조작한 토큰이 로그인 화면으로 돌아가는지 테스트를 추가했습니다. (`tests/auth.spec.ts`)

**결과**

개선 전후 코드를 각각 빌드해 로컬에서 띄우고, Supabase 요청마다 지연을 넣어 10번씩 잰 중앙값입니다. 지연은 미국 동부↔도쿄를 150ms, 같은 지역을 3ms로 가정했습니다.

| 화면 | 개선 전 | 로그인 확인만 개선 | 서버 이전까지 | 변화 |
|---|---|---|---|---|
| 대시보드 | 650ms | 326ms | 45ms | 약 93% 단축 |
| 프로젝트 | 471ms | 171ms | 16ms | 약 97% 단축 |

| 차례대로 기다리는 왕복 | 개선 전 | 개선 후 |
|---|---|---|
| 대시보드 | 4번 | 2번 |
| 프로젝트 | 3번 | 1번 |

재현 환경에서 잰 값이라 실제 사이트의 체감 시간과는 다릅니다. 사용자와 서버 사이의 거리, 실제 DB 처리 시간, 서버가 처음 깨어나는 시간은 들어 있지 않습니다.
배포 후 실제 사이트에서는 서버 지역이 `iad1`에서 `hnd1`로 바뀐 것을 확인했습니다.

### 계정을 바꿔도 이전 사람의 화면이 남는 문제

로그아웃하고 다른 계정으로 들어가면, 화면 메모리에 남아 있던 이전 계정의 데이터가 잠깐 보일 수 있었습니다.
로그인과 로그아웃 때는 페이지를 새로 불러오도록 바꿔서 화면 상태를 완전히 비우고, Playwright 테스트로 두 계정을 번갈아 로그인했을 때 노트가 섞이지 않는지 확인했습니다. (`tests/auth.spec.ts`)

### 배포 후에도 옛날 화면이 보이는 문제

PWA 서비스 워커가 Next.js 빌드 파일까지 캐시해서, 새로 배포해도 옛날 CSS와 새 화면이 섞여서 깨져 보였습니다.
`/_next/` 경로는 캐시하지 않도록 빼고, 앱이 직접 만든 캐시만 정리하도록 고쳤습니다. (`tests/cache.spec.ts`)

### 할 일은 저장됐는데 일정이 안 생기는 문제

할 일 저장과 일정 생성이 따로 요청되다 보니, 두 번째 요청만 실패하면 할 일은 있는데 캘린더에는 안 보이는 상태가 됐습니다.
일정 저장이 실패하면 "할 일은 저장됐지만 일정 반영에 실패했다"고 알려 주고, 다시 저장하면 같은 할 일 ID로 일정을 덮어써서 중복 없이 복구되게 했습니다.

## 기술 스택

| 구분 | 사용 기술 |
|---|---|
| 프레임워크 | Next.js 16 (App Router), React 19, TypeScript |
| 스타일 | Tailwind CSS 4 |
| 폼 · 검증 | React Hook Form, Zod |
| 백엔드 | Supabase (Auth, PostgreSQL, RLS) |
| 테스트 | Playwright (데스크톱·모바일 Chromium) |
| 외부 API | Open-Meteo (날씨) |

별도 백엔드 서버 없이 Supabase가 인증과 DB를 맡습니다.

## 구조

```mermaid
flowchart LR
  Proxy[proxy.ts: 세션 갱신 · 보호 경로] --> UI[서버 대시보드 / 클라이언트 관리 화면]
  UI --> Auth[Supabase Auth]
  UI --> DB[Supabase DB · RLS]
  DB --> Tasks[tasks]
  Tasks --> Events[events: 할 일 기반 일정]
  Tasks --> Project[projects: 진행률]
```

주요 테이블: `tasks`, `projects`, `events`, `goals`, `daily_goals`, `habits`, `habit_records`, `notes`, `journal_entries`, `cs_study_logs`, `resources`, `settings`

```text
src/app/          페이지 (대시보드, 할 일, 플래너, 프로젝트, 목표, 습관, 노트 등)
src/components/   화면 컴포넌트
src/lib/          타입, 날짜 유틸, Supabase 클라이언트
src/proxy.ts      세션 갱신과 보호 경로
supabase/         스키마와 마이그레이션
tests/            Playwright 테스트
public/           아이콘, 서비스 워커
```

## 실행 방법

Node.js 22 이상을 권장합니다.

```sh
npm ci
cp .env.example .env.local   # NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY 입력
npm run dev
```

새 Supabase 프로젝트라면 SQL Editor에서 [supabase/schema.sql](supabase/schema.sql)을 한 번 실행하고, [supabase/migrations](supabase/migrations)를 날짜 순으로 적용합니다.
이메일 인증 설정은 [AUTHENTICATION.md](AUTHENTICATION.md)를 참고하세요.

```sh
npm run lint
npm run build
npx playwright install chromium
npm run test:auth   # tests/ 전체 실행
```

## 앞으로 하고 싶은 것

- 오프라인에서도 할 일을 추가하고 나중에 동기화하기
- 저널 지난 기록 모아 보기
- 할 일과 일정 저장을 하나의 DB 함수로 묶어서 부분 실패 없애기
