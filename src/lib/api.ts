// Spring 서버를 부르는 공통 함수. 화면·훅은 fetch 를 직접 쓰지 말고 api() 만 쓰세요. 쓰는 법은 docs/SPRING_API.md
//
// 토큰은 두 개예요.
//   Access 토큰(30분)  : 이 파일의 변수에만 둠. 새로고침하면 사라지고, 아래 Refresh 쿠키로 다시 받음
//   Refresh 토큰(14일) : 서버가 준 HttpOnly 쿠키. 자바스크립트로 읽을 수 없고 브라우저가 알아서 보냄

if (import.meta.env.PROD && !import.meta.env.VITE_API_BASE_URL) {
  throw new Error("VITE_API_BASE_URL 이 없습니다. 서버 주소를 설정하세요.");
}
const BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8080").replace(/\/$/, "");

/** 서버가 알려 준 오류. 화면에서는 code 로 구분하세요 (message 는 바뀔 수 있어요) */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors: { field: string; reason: string }[];

  constructor(status: number, body?: { code?: string; message?: string; fieldErrors?: { field: string; reason: string }[] } | null) {
    super(body?.message ?? `서버 오류 (${status})`);
    this.name = "ApiError";
    this.status = status;
    this.code = body?.code ?? "UNKNOWN";
    this.fieldErrors = body?.fieldErrors ?? [];
  }
}

export interface ApiOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** 보낼 값. JSON 으로 바꿔서 보내요 */
  body?: unknown;
}

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;

// ── 로그인 상태가 바뀐 것을 AuthProvider 에 알리기 ──
/** ended: 로그인이 끝남 / switched: 다른 탭에서 다른 계정으로 바뀜 */
export type SessionEvent = "ended" | "switched";
const listeners = new Set<(event: SessionEvent) => void>();

export function onSessionEvent(listener: (event: SessionEvent) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const notify = (event: SessionEvent) => listeners.forEach((listener) => listener(event));

// 한 탭에서 로그아웃하면 다른 탭도 로그아웃
const channel = typeof window !== "undefined" && "BroadcastChannel" in window ? new BroadcastChannel("ybsy-auth") : null;
channel?.addEventListener("message", () => {
  accessToken = null;
  notify("ended");
});

/** 이 브라우저의 로그인 상태를 비워요 (서버 호출 없음) */
export function clearSession() {
  accessToken = null;
  channel?.postMessage("ended");
  notify("ended");
}

// ── 요청 보내기 ──
function send(path: string, { method = "GET", body }: ApiOptions, token: string | null): Promise<Response> {
  return fetch(`${BASE_URL}${path}`, {
    method,
    credentials: "include", // Refresh 쿠키를 주고받으려면 필요
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function read<T>(res: Response): Promise<T> {
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/**
 * 서버 API 를 부르고 응답 JSON 을 돌려줘요. 실패하면 ApiError, 연결이 안 되면 TypeError.
 * Access 토큰이 만료됐으면(401) 새로 받아서 한 번만 다시 보내요.
 */
export async function api<T = void>(path: string, options: ApiOptions = {}): Promise<T> {
  const used = accessToken;
  const res = await send(path, options, used);
  if (res.status !== 401) return read<T>(res);

  // 기다리는 사이 다른 요청이 이미 새 토큰을 받았으면 그것을 씀
  const renewed = (accessToken !== null && accessToken !== used) || (await refreshSession());
  return read<T>(renewed ? await send(path, options, accessToken) : res);
}

// ── 로그인·재발급·로그아웃 ──
/**
 * 쿠키를 바꾸는 요청은 모든 탭을 통틀어 한 번에 하나만 보내요.
 * Refresh 토큰은 한 번 쓰면 버려지고, 버린 토큰을 또 보내면 서버가 도난으로 보고 모든 기기를 로그아웃시켜요.
 */
function withAuthLock<T>(run: () => Promise<T>): Promise<T> {
  // navigator.locks 는 https 와 localhost 에서만 있어요
  return navigator.locks ? (navigator.locks.request("ybsy-auth", run) as Promise<T>) : run();
}

/** 로그인 (POST /auth/google, /auth/demo). 성공하면 토큰을 기억해요 */
export function signIn(path: "/auth/google" | "/auth/demo", body: unknown): Promise<void> {
  return withAuthLock(async () => {
    accessToken = (await read<{ accessToken: string }>(await send(path, { method: "POST", body }, null))).accessToken;
  });
}

/** Refresh 쿠키로 새 Access 토큰 받기. 로그인이 끝났으면 false. 연결 실패·서버 오류는 던져요 (로그아웃시키지 않음) */
export function refreshSession(): Promise<boolean> {
  refreshing ??= withAuthLock(async () => {
    const before = accessToken;
    const res = await send("/auth/refresh", { method: "POST" }, null);
    if (res.status === 401) {
      accessToken = null;
      if (before) notify("ended");
      return false;
    }
    const next = (await read<{ accessToken: string }>(res)).accessToken;
    if (before && userIdOf(before) !== userIdOf(next)) {
      // 다른 탭에서 다른 계정으로 로그인함. 보내던 요청이 그 계정에 저장되면 안 되므로 여기서 멈춤
      accessToken = null;
      notify("switched");
      return false;
    }
    accessToken = next;
    return true;
  }).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** 이 기기에서만 로그아웃. 실패하면 던지고 로그인 상태를 그대로 둬요 (쿠키가 남아 있기 때문) */
export async function signOut(): Promise<void> {
  await withAuthLock(async () => read<void>(await send("/auth/logout", { method: "POST" }, null)));
  clearSession();
}

/** JWT 가운데 부분에 적힌 사용자 id. 같은 사람인지 비교할 때만 써요 (진짜인지 검사는 서버가 함) */
function userIdOf(token: string): string | null {
  try {
    return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub ?? null;
  } catch {
    return null;
  }
}
