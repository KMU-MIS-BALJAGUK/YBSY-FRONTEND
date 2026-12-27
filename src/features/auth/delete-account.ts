import { useMutation } from "@tanstack/react-query";
import { api, ApiError, clearSession } from "@/lib/api";
import { clearOnboardingDraft } from "./onboarding-draft";

/** 데모 계정(@hakgi.test)은 탈퇴를 막아요 (서버도 막음) */
export const isDemoEmail = (email: string | undefined) => Boolean(email?.endsWith("@hakgi.test"));

/** 탈퇴 오류를 화면 문장으로 */
export function toDeleteAccountMessage(error: unknown): string {
  if (error instanceof TypeError) return "서버에 연결하지 못했어요. 인터넷 연결을 확인하세요.";
  if (error instanceof ApiError && error.code === "USER_DEMO_ACCOUNT_CANNOT_DELETE") return "데모 계정은 탈퇴할 수 없어요. 데이터 초기화를 써 주세요.";
  return "탈퇴하지 못했어요. 잠시 뒤 다시 시도하세요.";
}

/**
 * 회원 탈퇴 (10/28) — 로그인 계정을 지우면 계획·자격증·기록·학기 설정 등 모든 정보가 함께 지워져요 (DELETE /me).
 * 지운 뒤 이 브라우저에 남은 로그인 정보·온보딩 초안도 지우고 로그인 화면으로.
 */
export function useDeleteMyAccount(userId: string | undefined) {
  return useMutation({
    mutationFn: () => api("/me", { method: "DELETE" }),
    onSuccess: () => {
      clearOnboardingDraft(userId);
      // Refresh 쿠키는 서버가 탈퇴 응답에서 지워 줘요. 이 브라우저의 로그인 상태만 비우면 돼요
      clearSession();
      window.location.assign("/login");
    },
  });
}
