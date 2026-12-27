// 프로필(학기 설정) 저장 훅 — 온보딩(S-07, FR-01-11)과 설정(S-12, FR-01-12)에서 사용.
// 불러오기는 ./api.ts 의 useProfile(userId) 를 그대로 씁니다.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import type { Profile } from "@/types/database";
import { useAuth } from "./auth-context";
import { fetchProfile, profileKeys } from "./api";
import { toSettingsRequest } from "./server-profile";

export interface ProfileInput {
  display_name?: string;
  /** 요일별 가용 시간 [월~일] 0~24. 넣으면 합계가 available_hours 로 함께 저장돼요 (10/24 QA) */
  daily_hours?: number[];
  /** 공부 스타일 steady 꾸준형 / normal 보통 / cram 벼락치기형 (10/26) */
  study_style?: "steady" | "normal" | "cram";
  /** 학기 시작일 "YYYY-MM-DD" = 1주차 첫날 (10/24 QA: 월요일로 바꾸지 않음) */
  semester_start?: string;
  /** 1~16, 기본 8 */
  midterm_week?: number;
  /** 1~16, 기본 15 */
  final_week?: number;
  /**
   * true 면 개인정보 수집·이용 동의를 기록합니다 (NFR-LEGAL-1).
   * 동의 시각은 서버가 한 번만 기록하고, 이후에는 바뀌지 않아요.
   */
  agree_privacy?: boolean;
}

export interface ProfileUpdateResult {
  profile: Profile;
  /** 개강일을 바꿔서 날짜가 새 학기 밖으로 나간 계획 수 (서버가 나머지 계획의 주차는 다시 맞춰 줘요) */
  outsidePlanCount: number;
}

/** 프로필 저장 오류를 화면에 보여 줄 한국어 문장으로 (NFR-USE-2) */
export function toProfileMessage(error: unknown): string {
  if (error instanceof TypeError) return "서버에 연결하지 못했어요. 인터넷 연결을 확인하세요.";
  if (error instanceof ApiError && error.code === "INVALID_INPUT") return "입력값을 확인하세요. 요일별 시간은 0~24시간(합계 1시간 이상), 시험 주차는 1~16주차, 이름은 40자까지예요.";
  return "설정을 저장하지 못했어요. 잠시 뒤 다시 시도하세요.";
}

/**
 * 학기 설정·이름·동의 저장. 넘긴 값만 바뀝니다.
 * 온보딩 예: mutate({ daily_hours: [8, 8, 8, 8, 8, 6, 4], semester_start: "2026-09-01", midterm_week: 8, final_week: 15, agree_privacy: true })
 * 저장되면 프로필 캐시가 바뀌어 온보딩 가드와 예보가 새 값으로 다시 판단합니다.
 */
export function useUpdateProfile() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const key = profileKeys.detail(user?.id ?? "anonymous");
  return useMutation({
    mutationFn: async ({ agree_privacy, display_name, ...settings }: ProfileInput): Promise<ProfileUpdateResult> => {
      if (!user) throw new Error("로그인이 필요해요.");
      let outsidePlanCount = 0;
      if (Object.values(settings).some((value) => value !== undefined)) {
        // 서버는 학기 설정을 한꺼번에 받으므로, 안 넘긴 값은 지금 값으로 채움
        const current = queryClient.getQueryData<Profile>(key) ?? (await fetchProfile());
        const body = toSettingsRequest({ ...current, ...settings });
        outsidePlanCount = (await api<{ outsidePlanCount: number }>("/semesters/current", { method: "PUT", body })).outsidePlanCount;
      }
      if (display_name !== undefined || agree_privacy) {
        await api("/me", {
          method: "PATCH",
          body: {
            ...(display_name !== undefined ? { displayName: display_name.trim() } : {}),
            ...(agree_privacy ? { privacyAgreed: true } : {}),
          },
        });
      }
      return { profile: await fetchProfile(), outsidePlanCount };
    },
    onSuccess: ({ profile }) => queryClient.setQueryData(key, profile),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}
