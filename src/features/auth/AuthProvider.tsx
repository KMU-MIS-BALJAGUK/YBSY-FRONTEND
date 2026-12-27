import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, onSessionEvent, refreshSession } from "@/lib/api";
import { AuthContext, type AuthStatus, type AuthUser } from "./auth-context";
import { finishGoogleLogin, isGoogleCallback } from "./google";
import type { MeResponse } from "./server-profile";

type AuthState = { status: AuthStatus; user: AuthUser | null; error: unknown };

async function loadUser(): Promise<AuthUser> {
  const me = await api<MeResponse>("/me");
  return { id: String(me.id), email: me.email };
}

async function openSession(): Promise<AuthState> {
  try {
    // Google 에서 막 돌아왔으면 로그인을 마치고, 아니면 Refresh 쿠키로 로그인 상태를 되살림
    const signedIn = (await finishGoogleLogin()) || (await refreshSession());
    if (signedIn) return { status: "authenticated", user: await loadUser(), error: null };
    return { status: "unauthenticated", user: null, error: null };
  } catch (error) {
    // 서버가 잠깐 꺼진 것을 로그아웃으로 착각하지 않게 따로 구분. 콜백 화면은 실패 안내가 따로 있음
    return { status: isGoogleCallback() ? "unauthenticated" : "error", user: null, error };
  }
}

// 개발 모드(StrictMode)는 effect 를 두 번 실행해요. Google code 와 Refresh 토큰은 한 번만 쓸 수 있어서 결과를 같이 씀
let opening: Promise<AuthState> | null = null;

/** 로그인 상태의 단일 출처(single source of truth). 데이터 조회는 TanStack Query 에 맡깁니다. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({ status: "loading", user: null, error: null });

  useEffect(() => {
    let active = true;
    const stop = onSessionEvent((event) => {
      if (event === "switched") {
        window.location.assign("/");
        return;
      }
      // 다른 사용자의 데이터가 남지 않도록 전부 비움
      queryClient.clear();
      setState({ status: "unauthenticated", user: null, error: null });
    });
    opening ??= openSession();
    void opening.then((next) => active && setState(next));
    return () => {
      active = false;
      stop();
    };
  }, [queryClient]);

  const completeSignIn = useCallback(async () => {
    const user = await loadUser();
    setState({ status: "authenticated", user, error: null });
  }, []);

  const retry = useCallback(() => {
    setState({ status: "loading", user: null, error: null });
    opening = openSession();
    void opening.then(setState);
  }, []);

  const value = useMemo(() => ({ ...state, completeSignIn, retry }), [state, completeSignIn, retry]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
