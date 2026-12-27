import { beforeEach, describe, expect, it, vi } from "vitest";

const jwt = (sub: string, n = 0) => `h.${btoa(JSON.stringify({ sub, n }))}.s`;
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
type Handler = (path: string, token: string | null) => Response | Promise<Response>;

/** 모듈 안의 토큰이 테스트끼리 섞이지 않게 매번 새로 불러와요 */
async function setup(handler: Handler) {
  vi.resetModules();
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push(path);
    return handler(path, new Headers(init.headers).get("Authorization")?.replace("Bearer ", "") ?? null);
  });
  const lib = await import("./api");
  const events: string[] = [];
  lib.onSessionEvent((e) => events.push(e));
  return { ...lib, calls, events, count: (path: string) => calls.filter((p) => p === path).length };
}

describe("api(): 서버 호출 공통 함수", () => {
  beforeEach(() => vi.unstubAllGlobals());

  it("여러 요청이 동시에 401 을 받아도 재발급은 한 번만 하고 모두 다시 보낸다", async () => {
    let refreshed = 0;
    const t = await setup((path, token) => {
      if (path === "/auth/demo") return json(200, { accessToken: jwt("1") });
      if (path === "/auth/refresh") return json(200, { accessToken: jwt("1", ++refreshed) });
      return token === jwt("1", 1) ? json(200, { path }) : json(401, { code: "UNAUTHORIZED" });
    });
    await t.signIn("/auth/demo", {});
    const results = await Promise.all(["/a", "/b", "/c", "/d", "/e"].map((p) => t.api<{ path: string }>(p)));
    expect(results.map((r) => r.path)).toEqual(["/a", "/b", "/c", "/d", "/e"]);
    expect(t.count("/auth/refresh")).toBe(1);
  });

  it("재발급도 401 이면 로그인이 끝났다고 알리고 반복하지 않는다", async () => {
    const t = await setup((path) => (path === "/auth/demo" ? json(200, { accessToken: jwt("1") }) : json(401, { code: "UNAUTHORIZED" })));
    await t.signIn("/auth/demo", {});
    await expect(t.api("/me")).rejects.toMatchObject({ status: 401, code: "UNAUTHORIZED" });
    expect(t.calls).toEqual(["/auth/demo", "/me", "/auth/refresh"]);
    expect(t.events).toEqual(["ended"]);
  });

  it("새 토큰으로도 401 이면 한 번만 다시 보내고 멈춘다", async () => {
    const t = await setup((path) => (path === "/auth/refresh" ? json(200, { accessToken: jwt("1") }) : json(401, { code: "UNAUTHORIZED" })));
    await expect(t.api("/me")).rejects.toMatchObject({ status: 401 });
    expect(t.calls).toEqual(["/me", "/auth/refresh", "/me"]);
  });

  it("재발급 때 서버가 꺼져 있거나 오류여도 로그아웃시키지 않는다", async () => {
    for (const fail of [() => Promise.reject(new TypeError("Failed to fetch")), () => json(500, { code: "INTERNAL_ERROR" })]) {
      const t = await setup((path) => {
        if (path === "/auth/demo") return json(200, { accessToken: jwt("1") });
        return path === "/auth/refresh" ? fail() : json(401, {});
      });
      await t.signIn("/auth/demo", {});
      await expect(t.api("/me")).rejects.toThrow();
      expect(t.events).toEqual([]);
    }
  });

  it("다른 탭에서 다른 계정으로 바뀌었으면 보내던 요청을 그 계정으로 다시 보내지 않는다", async () => {
    const t = await setup((path) => {
      if (path === "/auth/demo") return json(200, { accessToken: jwt("1") });
      return path === "/auth/refresh" ? json(200, { accessToken: jwt("2") }) : json(401, { code: "UNAUTHORIZED" });
    });
    await t.signIn("/auth/demo", {});
    await expect(t.api("/me", { method: "DELETE" })).rejects.toMatchObject({ status: 401 });
    expect(t.count("/me")).toBe(1);
    expect(t.events).toEqual(["switched"]);
  });

  it("오류 응답은 ApiError 로, 204 는 undefined 로 돌려준다", async () => {
    const fieldErrors = [{ field: "displayName", reason: "40자 이하" }];
    const t = await setup((path) => (path === "/bad" ? json(400, { code: "INVALID_INPUT", message: "m", fieldErrors }) : path === "/html" ? new Response("<html>", { status: 502 }) : json(204)));
    await expect(t.api("/bad")).rejects.toMatchObject({ status: 400, code: "INVALID_INPUT", message: "m", fieldErrors });
    await expect(t.api("/html")).rejects.toMatchObject({ status: 502, code: "UNKNOWN" });
    expect(await t.api("/empty", { method: "DELETE" })).toBeUndefined();
  });

  it("로그아웃에 실패하면 로그인 상태를 그대로 둔다", async () => {
    let status = 500;
    const t = await setup((path) => (path === "/auth/logout" ? json(status) : json(200, {})));
    await expect(t.signOut()).rejects.toThrow();
    expect(t.events).toEqual([]);
    status = 204;
    await t.signOut();
    expect(t.events).toEqual(["ended"]);
  });
});
