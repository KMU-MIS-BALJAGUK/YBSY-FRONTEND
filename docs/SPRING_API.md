# Spring 서버 연동 안내

Supabase 대신 우리 Spring 서버([YBSY-BACKEND](https://github.com/KMU-MIS-BALJAGUK/YBSY-BACKEND))를 부르도록 바꾸는 작업이에요. 모두 옮길 때까지 `spring-api` 브랜치에 모으고, `main` 에는 마지막에 한 번에 합쳐요. (`main` 은 지금 운영 사이트예요)

## 실행하기

1. 백엔드 저장소에서 MySQL 과 서버를 켜요 (`docker compose up -d`, `./gradlew bootRun`).
2. 이 저장소에서 `.env.example` 을 `.env.local` 로 복사하고 `VITE_GOOGLE_CLIENT_ID` 를 채워요. 데모 로그인만 쓸 거면 비워 둬도 돼요.
3. `pnpm install`, `pnpm dev` 를 실행하고 http://localhost:5173 을 열어요.

데모 계정은 처음 로그인할 때 **빈 계정**으로 만들어져요. 1차의 시연용 계획은 들어 있지 않아요.

## 옮기는 방법

**화면은 고치지 않고, 훅 안에서 부르는 곳만 바꿔요.**

```ts
import { api } from "@/lib/api";

// 전: const { data, error } = await supabase.from("plan_categories").select("*");
const rows = await api<CategoryResponse[]>("/categories");

await api("/categories", { method: "POST", body: { name } });
await api(`/categories/${id}`, { method: "DELETE" });
```

- 토큰, 재발급, 로그인 만료는 `api()` 가 알아서 해요. `fetch` 를 직접 쓰지 마세요.
- 서버는 `camelCase`, 화면은 `snake_case` 를 써요. **훅에서 서버 응답을 `types/database.ts` 모양으로 바꿔서** 돌려주세요. 예시: `src/features/auth/server-profile.ts`
- 서버 id 는 숫자, 화면 id 는 문자열이에요. 받을 때 `String(id)`, 본문으로 보낼 때 `Number(id)` 로 바꿔요.
- 오류는 `ApiError` 로 와요. `error.code` 로 구분하고, 1차의 `P0030` 같은 코드는 서버 코드(`PLAN_LIMIT_EXCEEDED`)로 바꿔요. 연결 실패는 전처럼 `TypeError` 예요.
- 요청과 응답 모양은 서버를 켜고 http://localhost:8080/swagger-ui.html 에서 봐요.

## 누가 무엇을

| 담당 | 파일 | 상태 |
|---|---|---|
| A | `lib/api.ts`, `features/auth/` 의 로그인·프로필·탈퇴·학기 전환 | ✅ |
| B | `auth/next-semester.ts`, `plans/categories.ts`, `forecast/logs.ts`, `plans/ai.ts`, `review/semester-file.ts` | ⬜ |
| C | `plans/api.ts` (온보딩 저장 포함), `certificates/api.ts` | ✅ |

- `plans/api.ts` 의 `useSyncPlanWeeks` 는 이제 안 써요. 개강일을 바꾸면 서버가 주차를 다시 맞춰요. 옮길 때 지워 주세요.
- 서버에 아직 없는 기능: 이번 학기 초기화(`reset-semester.ts`), AI 시간표 읽기, AI 온보딩 초안. `main` 에 합치기 전에 만들거나 버튼을 숨겨야 해요.
- 모두 옮기면 `src/lib/supabase.ts` 와 `@supabase/supabase-js` 를 지우고, `vercel.json` 의 `connect-src` 를 서버 주소로 바꿔요.
