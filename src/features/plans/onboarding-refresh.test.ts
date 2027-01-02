import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryObserver } from "@tanstack/react-query";

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useMutation: (options: unknown) => options,
  useQueryClient: () => state.client,
}));
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ user: { id: "7" } }) }));
import { useSaveOnboardingPlans } from "./api";

describe("온보딩 저장 후 홈 데이터 갱신", () => {
  it("느린 계획과 자격증 조회가 끝날 때까지 이전 데이터로 이동하지 않는다", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    state.client = client;
    const keys = [["plans", "7"], ["user_certificates", "7"], ["certificates", "7"]];
    const finish: Array<(value: string) => void> = [];
    const unsubscribe = keys.map((queryKey) => {
      const observer = new QueryObserver(client, {
        queryKey, initialData: "이전 데이터",
        queryFn: () => new Promise<string>((resolve) => finish.push(resolve)),
      });
      return observer.subscribe(() => {});
    });
    const unrelated = vi.fn(() => Promise.resolve("다른 데이터"));
    const other = new QueryObserver(client, { queryKey: ["other"], initialData: "기존", queryFn: unrelated });
    unsubscribe.push(other.subscribe(() => {}));

    const save = useSaveOnboardingPlans() as unknown as { onSettled: () => Promise<unknown> };
    let completed = false;
    const pending = save.onSettled().then(() => { completed = true; });
    expect(finish).toHaveLength(3);
    expect(unrelated).not.toHaveBeenCalled();
    finish[0]("새 계획");
    finish[1]("새 선택");
    await Promise.resolve();
    expect(completed).toBe(false);
    finish[2]("새 회차");
    await pending;
    expect(keys.map((key) => client.getQueryData(key))).toEqual(["새 계획", "새 선택", "새 회차"]);
    unsubscribe.forEach((fn) => fn());
    client.clear();
  });
});
