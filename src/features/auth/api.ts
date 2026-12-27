import { useMutation, useQuery } from "@tanstack/react-query";
import { api, signOut } from "@/lib/api";
import type { Profile } from "@/types/database";
import { startGoogleLogin } from "./google";
import { toProfile, type MeResponse, type SemesterResponse } from "./server-profile";

// 팀 결정(2026-10-13): 로그인은 Google만 (docs/AUTH.md). 데모 계정 로그인은 ./demo.ts

const RETURN_TO_KEY = "hakgi:returnTo";

/** 소셜 로그인처럼 페이지를 떠났다 돌아오는 흐름에서 원래 가려던 경로를 보관 */
export const returnTo = {
  save(path: string | undefined) {
    if (path && path.startsWith("/") && !path.startsWith("//")) sessionStorage.setItem(RETURN_TO_KEY, path);
  },
  take(): string {
    const path = sessionStorage.getItem(RETURN_TO_KEY);
    sessionStorage.removeItem(RETURN_TO_KEY);
    return path && path.startsWith("/") && !path.startsWith("//") ? path : "/";
  },
};

export function useGoogleSignIn() {
  return useMutation({
    mutationFn: async (from?: string) => {
      returnTo.save(from);
      await startGoogleLogin();
      // 성공하면 브라우저가 구글로 이동하므로 이후 코드는 실행되지 않습니다.
    },
  });
}

export function useSignOut() {
  return useMutation({
    // 이 기기에서만 로그아웃해요. 다른 기기는 그대로
    mutationFn: signOut,
  });
}

export const profileKeys = {
  detail: (userId: string) => ["profile", userId] as const,
};

/** 내 정보와 지금 학기 설정을 불러와 하나로 합쳐요 */
export async function fetchProfile(): Promise<Profile> {
  const [me, semesters] = await Promise.all([api<MeResponse>("/me"), api<SemesterResponse[]>("/semesters")]);
  return toProfile(me, semesters);
}

export function useProfile(userId: string | undefined) {
  return useQuery({
    queryKey: profileKeys.detail(userId ?? "anonymous"),
    enabled: Boolean(userId),
    queryFn: fetchProfile,
  });
}
