// 자격증 데이터 훅 (F-04) — 회차 목록(공용), 내가 고른 회차, 고르기·수정·해제.
// 바꾸면 내 자격증 캐시가 바뀌어 useForecastData 의 예보도 바로 다시 계산됩니다 (FR-04-7).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/features/auth/auth-context";
import type { Certificate, UserCertificate } from "@/types/database";

export interface CertificateResponse {
  id: number; name: string; round: string; applyStart: string | null; applyEnd: string | null;
  applyStartInferred: boolean | null; applyEndInferred: boolean | null; examDate: string;
  examEndDate: string | null; scheduleStatus: "verified" | "unverified" | "estimated";
  registrationVerified: boolean; prepWeeks: number; defaultStudyHours: number;
  sourceUrl: string | null; custom: boolean;
}
export interface UserCertificateResponse {
  certificateId: number; prepWeeks: number; studyHours: number; certificate: CertificateResponse;
}
export function toCertificate(row: CertificateResponse, userId: string): Certificate {
  return { id: String(row.id), name: row.name, round: row.round, apply_start: row.applyStart ?? "",
    apply_end: row.applyEnd ?? "", exam_date: row.examDate, prep_weeks: row.prepWeeks,
    default_study_hours: row.defaultStudyHours, source_url: row.sourceUrl,
    owner_id: row.custom ? userId : null, schedule_status: row.scheduleStatus,
    registration_verified: row.registrationVerified, exam_end_date: row.examEndDate,
    apply_start_inferred: row.applyStartInferred, apply_end_inferred: row.applyEndInferred };
}
export function toUserCertificate(row: UserCertificateResponse, userId: string): UserCertificate {
  return { certificate_id: String(row.certificateId), prep_weeks: row.prepWeeks, study_hours: row.studyHours,
    user_id: userId, semester_id: "", notified_at: null };
}

export const certificateKeys = {
  /** 공용 회차 + 내가 직접 추가한 회차라 사용자마다 달라요 (10/24) */
  all: (userId: string) => ["certificates", userId] as const,
  mine: (userId: string) => ["user_certificates", userId] as const,
};

export class ApplyClosedError extends Error {
  constructor() {
    super("접수가 끝난 회차라 고를 수 없어요. 다른 회차를 골라 주세요.");
  }
}

/** 자격증 저장 오류를 화면에 보여 줄 한국어 문장으로 (NFR-USE-2) */
export function toCertificateMessage(error: unknown): string {
  if (error instanceof ApplyClosedError) return error.message;
  if (error instanceof TypeError) return "서버에 연결하지 못했어요. 인터넷 연결을 확인하세요.";
  const code = (error as { code?: string } | null)?.code;
  if (code === "CERTIFICATE_REGISTRATION_CLOSED") return new ApplyClosedError().message;
  if (code === "CERTIFICATE_ALREADY_SELECTED") return "이미 선택한 회차예요.";
  if (code === "CERTIFICATE_DUPLICATED" || code === "23505") return "이미 있는 자격증·회차예요. 이름이나 회차를 다르게 써 주세요.";
  if (code === "INVALID_INPUT" || code === "23514") return "준비 기간은 1~16주, 주당 학습 시간은 1~40시간, 접수 마감은 시험일보다 앞이어야 해요.";
  if (code === "CERTIFICATE_OWN_LIMIT_EXCEEDED" || code === "P0033") return "자격증은 20개까지 직접 추가할 수 있어요.";
  return "자격증을 저장하지 못했어요. 잠시 뒤 다시 시도하세요.";
}

/** 전체 자격증 회차 (공용 + 내가 직접 추가한 것, 로그인 사용자만). 검색·묶기는 searchCertificates 사용 */
export function useCertificates() {
  const { user } = useAuth();
  return useQuery({
    queryKey: certificateKeys.all(user?.id ?? "anonymous"),
    enabled: Boolean(user),
    staleTime: 10 * 60_000, // 팀이 대시보드에서만 바꾸는 데이터라 자주 다시 부를 필요 없음
    queryFn: async (): Promise<Certificate[]> => {
      return (await api<CertificateResponse[]>("/certificates")).map((c) => toCertificate(c, user!.id));
    },
  });
}

/** 내가 고른 회차 목록 */
export function useMyCertificates() {
  const { user } = useAuth();
  return useQuery({
    queryKey: certificateKeys.mine(user?.id ?? "anonymous"),
    enabled: Boolean(user),
    queryFn: async (): Promise<UserCertificate[]> => {
      return (await api<UserCertificateResponse[]>("/me/certificates")).map((c) => toUserCertificate(c, user!.id));
    },
  });
}

function useMineKey() {
  const { user } = useAuth();
  return certificateKeys.mine(user?.id ?? "anonymous");
}

/**
 * 회차 고르기 (FR-04-3). 준비 기간·학습 시간을 안 넘기면 회차 기본값을 씁니다.
 * 접수 마감된 회차는 ApplyClosedError (FR-04-2, 화면에서도 미리 막으세요).
 */
export function useAddCertificate() {
  const key = useMineKey();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      certificate,
      prep_weeks,
      study_hours,
    }: {
      certificate: Pick<Certificate, "id" | "apply_start" | "apply_end" | "prep_weeks" | "default_study_hours"> &
        Partial<Pick<Certificate, "owner_id">>;
      prep_weeks?: number;
      study_hours?: number;
    }): Promise<UserCertificate> => {
      const row = await api<UserCertificateResponse>("/me/certificates", { method: "POST", body: {
        certificateId: Number(certificate.id), prepWeeks: prep_weeks ?? certificate.prep_weeks,
        studyHours: study_hours ?? certificate.default_study_hours,
      } });
      return toUserCertificate(row, user!.id);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** 고른 회차의 준비 기간·주당 학습 시간 바꾸기 (FR-04-3) */
export function useUpdateMyCertificate() {
  const key = useMineKey();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      certificate_id,
      prep_weeks,
      study_hours,
    }: Pick<UserCertificate, "certificate_id" | "prep_weeks" | "study_hours">): Promise<UserCertificate> => {
      const row = await api<UserCertificateResponse>(`/me/certificates/${encodeURIComponent(certificate_id)}`, {
        method: "PATCH", body: { prepWeeks: prep_weeks, studyHours: study_hours },
      });
      return toUserCertificate(row, user!.id);
    },
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<UserCertificate[]>(key);
      queryClient.setQueryData<UserCertificate[]>(key, (old) =>
        old?.map((uc) => (uc.certificate_id === next.certificate_id ? { ...uc, ...next } : uc)),
      );
      return { previous };
    },
    onError: (_error, _vars, context) => queryClient.setQueryData(key, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** 고른 회차 해제 (FR-04-7). 그래프에서 준비 시간이 바로 빠지도록 먼저 목록에서 뺍니다. */
export function useRemoveMyCertificate() {
  const key = useMineKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (certificate_id: string) => {
      await api(`/me/certificates/${encodeURIComponent(certificate_id)}`, { method: "DELETE" });
    },
    onMutate: async (certificate_id) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<UserCertificate[]>(key);
      queryClient.setQueryData<UserCertificate[]>(key, (old) => old?.filter((uc) => uc.certificate_id !== certificate_id));
      return { previous };
    },
    onError: (_error, _id, context) => queryClient.setQueryData(key, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** 직접 추가하는 자격증 입력값 (10/24 QA) */
export interface OwnCertificateInput {
  name: string;
  round: string;
  apply_start: string;
  apply_end: string;
  exam_date: string;
  prep_weeks: number;
  study_hours: number;
  source_url: string | null;
}

/** 목록에 없는 자격증을 직접 추가하고 바로 고르기까지 (내 계정에서만 보여요) */
export function useCreateOwnCertificate() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id ?? "anonymous";
  return useMutation({
    mutationFn: async ({ study_hours, ...input }: OwnCertificateInput): Promise<Certificate> => {
      const row = await api<UserCertificateResponse>("/certificates/custom", { method: "POST", body: {
        name: input.name.trim(), round: input.round.trim(), applyStart: input.apply_start || null,
        applyEnd: input.apply_end || null, examDate: input.exam_date, prepWeeks: input.prep_weeks,
        studyHours: study_hours, sourceUrl: input.source_url,
      } });
      return toCertificate(row.certificate, userId);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: certificateKeys.all(userId) });
      void queryClient.invalidateQueries({ queryKey: certificateKeys.mine(userId) });
    },
  });
}

/** 직접 추가한 자격증 지우기 (고른 것도 함께 빠져요) */
export function useDeleteOwnCertificate() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id ?? "anonymous";
  return useMutation({
    mutationFn: async (id: string) => {
      await api(`/certificates/${encodeURIComponent(id)}`, { method: "DELETE" });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: certificateKeys.all(userId) });
      void queryClient.invalidateQueries({ queryKey: certificateKeys.mine(userId) });
    },
  });
}
