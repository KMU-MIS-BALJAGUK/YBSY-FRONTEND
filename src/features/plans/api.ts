// 계획 데이터 훅 (F-02) — 목록·추가·수정·삭제. 화면은 이 훅만 쓰고 supabase 를 직접 부르지 않습니다.
// 저장·수정·삭제하면 목록 캐시가 바뀌어 useForecastData 의 예보 그래프도 바로 다시 계산됩니다 (FR-02-3, FR-02-4).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/features/auth/auth-context";
import { certificateKeys } from "@/features/certificates/api";
import type { Plan, PlanLoadLevel, PlanPriority, PlanType } from "@/types/database";
import { MAX_PLANS } from "./defaults";

/**
 * 화면 폼에서 넘기는 값. user_id·id·시각은 DB가 채웁니다. 수업이 아니면 credits 는 null.
 * 10/24 QA: 기간은 날짜(start_date~end_date)로 고르고 주차는 날짜에서 계산해 함께 저장해요.
 * 사용자 지정 유형이면 type "custom" + category_id.
 */
export interface PlanInput {
  title: string;
  type: PlanType;
  credits: number | null;
  load_level: PlanLoadLevel;
  start_week: number;
  end_week: number;
  hours_per_week: number;
  start_date: string | null;
  end_date: string | null;
  priority: PlanPriority;
  category_id: string | null;
  /** 시험 없는 수업 (발표·과제로 평가, 10/26). 시험 주간 1.5배를 빼고 벼락치기는 끝나는 날 전으로. 수업만 */
  no_exam?: boolean;
  /** 이 시험만 봐요 (10/28): midterm / final. null 이면 둘 다 */
  exam_only?: "midterm" | "final" | null;
  /** 주로 공부·과제를 하는 요일 (0=월 … 6=일, 10/27). 비우면 아무 요일 */
  study_days?: number[] | null;
}

/** 온보딩 2단계 자격증 한 줄: 목록에서 고른 회차(certificate_id) 또는 직접 쓴 자격증(name·exam_date) */
export interface OnboardingCertificateInput {
  certificate_id: string | null;
  name: string;
  exam_date: string | null;
  prep_weeks: number;
  study_hours: number;
}

interface PlanResponse {
  id: number; title: string; type: string; credits: number | null; loadLevel: string;
  startWeek: number; endWeek: number; hoursPerWeek: number; startDate: string | null;
  endDate: string | null; priority: string; categoryId: number | null; noExam: boolean;
  examOnly: string | null; studyDays: number[] | null; stoppedAt: string | null;
  createdAt?: string | null; updatedAt?: string | null;
}

export function toPlan(row: PlanResponse, userId: string): Plan {
  const stopped = row.stoppedAt ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(row.stoppedAt)) : null;
  return { id: String(row.id), user_id: userId, semester_id: "", created_at: row.createdAt ?? "", updated_at: row.updatedAt ?? "",
    title: row.title, type: row.type, credits: row.credits, load_level: row.loadLevel,
    start_week: row.startWeek, end_week: row.endWeek, hours_per_week: row.hoursPerWeek,
    start_date: row.startDate, end_date: row.endDate, priority: row.priority,
    category_id: row.categoryId == null ? null : String(row.categoryId), no_exam: row.noExam,
    exam_only: row.examOnly, study_days: row.studyDays, stopped_at: stopped };
}

export function planRequest(input: PlanInput) {
  const value = clean(input);
  return { title: value.title, type: value.type, credits: value.credits, loadLevel: value.load_level,
    startWeek: value.start_week, endWeek: value.end_week, startDate: value.start_date, endDate: value.end_date,
    hoursPerWeek: value.hours_per_week, priority: value.priority,
    categoryId: value.category_id == null ? null : Number(value.category_id),
    noExam: value.no_exam, examOnly: value.exam_only, studyDays: value.study_days };
}

export function onboardingRequest(input: { plans: PlanInput[]; certificates: OnboardingCertificateInput[] }) {
  return { plans: input.plans.map(planRequest), certificates: input.certificates.map((c) => ({
    certificateId: c.certificate_id == null ? null : Number(c.certificate_id), name: c.name,
    examDate: c.exam_date, prepWeeks: c.prep_weeks, studyHours: c.study_hours,
  })) };
}

export const planKeys = {
  all: (userId: string) => ["plans", userId] as const,
};

export class PlanLimitError extends Error {
  constructor() {
    super(`계획은 ${MAX_PLANS}개까지 넣을 수 있어요. 끝난 계획을 지운 뒤 다시 추가하세요.`);
  }
}

/**
 * 같은 이름의 계획이 이미 있는지 (10/28). 앞뒤 공백·대소문자는 무시하고, 수정할 때는 자기 자신은 빼요.
 * 이름이 같으면 예보 목록·"왜 바쁜지" 설명에서 어느 계획인지 헷갈려서 막아요.
 */
export function hasSameTitle(plans: Pick<Plan, "id" | "title">[], title: string, exceptId?: string): boolean {
  const key = title.trim().toLowerCase();
  return plans.some((p) => p.id !== exceptId && p.title.trim().toLowerCase() === key);
}

export const SAME_TITLE_MESSAGE = "같은 이름의 계획이 이미 있어요. 구분되게 이름을 바꿔 주세요. (예: 운영체제 과제, 운영체제 시험공부)";

/** 계획 저장·삭제 오류를 화면에 보여 줄 한국어 문장으로 (NFR-USE-2) */
export function toPlanMessage(error: unknown): string {
  if (error instanceof PlanLimitError) return error.message;
  if (error instanceof TypeError) return "서버에 연결하지 못했어요. 인터넷 연결을 확인하세요.";
  const code = (error as { code?: string } | null)?.code;
  if (code === "PLAN_TITLE_DUPLICATED") return SAME_TITLE_MESSAGE;
  if (code === "PLAN_LIMIT_EXCEEDED" || code === "P0030") return new PlanLimitError().message; // DB 의 30개 상한 트리거 (plans_limit)
  if (code === "INVALID_INPUT" || code === "PLAN_INVALID_PERIOD" || code === "PLAN_INVALID_CLASS_OPTION" || code === "23514") return "입력값을 확인하세요. 계획명 1~30자, 기간(시작 ≤ 끝), 쓰는 시간 0.5~60(0.5 단위), 학점은 수업만 1~12예요.";
  if (code === "23503") return "고른 유형을 찾을 수 없어요. 유형을 다시 골라 주세요.";
  return "계획을 저장하지 못했어요. 잠시 뒤 다시 시도하세요.";
}

/** 수업이 아니면 학점을, 사용자 지정 유형이 아니면 유형 id 를 비워 DB 제약에 걸리지 않게 */
function clean(input: PlanInput): PlanInput {
  return {
    ...input,
    title: input.title.trim(),
    credits: input.type === "class" ? input.credits : null,
    no_exam: input.type === "class" ? Boolean(input.no_exam) : false,
    exam_only: input.type === "class" && !input.no_exam ? (input.exam_only ?? null) : null,
    study_days: input.study_days?.length ? [...new Set(input.study_days)].sort((a, b) => a - b) : null,
    category_id: input.type === "custom" ? input.category_id : null,
    load_level: input.type === "custom" ? "custom" : input.load_level,
  };
}

function useUserKey() {
  const { user } = useAuth();
  return { userId: user?.id, key: planKeys.all(user?.id ?? "anonymous") };
}

/** 내 계획 목록 (시작 주차 → 추가한 순서). 유형별 묶기는 groupPlansByType 사용 */
export function usePlans() {
  const { userId, key } = useUserKey();
  return useQuery({
    queryKey: key,
    enabled: Boolean(userId),
    queryFn: async (): Promise<Plan[]> => {
      return (await api<PlanResponse[]>("/plans")).map((p) => toPlan(p, userId!));
    },
  });
}

/** 계획 하나 (수정 화면). 목록을 이미 불러왔으면 그 값을 바로 씁니다. 없는 id 면 data 가 null */
export function usePlan(id: string | undefined) {
  const { userId, key } = useUserKey();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: [...key, "detail", id ?? ""],
    enabled: Boolean(userId && id),
    initialData: () => queryClient.getQueryData<Plan[]>(key)?.find((p) => p.id === id),
    queryFn: async (): Promise<Plan | null> => {
      try { return toPlan(await api<PlanResponse>(`/plans/${encodeURIComponent(id!)}`), userId!); }
      catch (error) { if (error instanceof ApiError && error.status === 404) return null; throw error; }
    },
  });
}

/** 계획 추가. 30개가 차 있으면 PlanLimitError (화면에서도 미리 막으세요) */
export function useCreatePlan() {
  const { userId, key } = useUserKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: PlanInput): Promise<Plan> => {
      return toPlan(await api<PlanResponse>("/plans", { method: "POST", body: planRequest(input) }), userId!);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** 계획 여러 개 한 번에 추가 (10/26: 시간표에서 읽은 수업, 말로 설정한 계획). 30개를 넘으면 PlanLimitError */
export function useCreatePlans() {
  const { key } = useUserKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (inputs: PlanInput[]): Promise<number> => {
      if (inputs.length === 0) return 0;
      await api("/plans/bulk", { method: "POST", body: { plans: inputs.map(planRequest) } });
      return inputs.length;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** 계획 수정. 목록을 먼저 바꿔 보여 주고(낙관적 업데이트) 실패하면 되돌립니다. */
export function useUpdatePlan() {
  const { userId, key } = useUserKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: PlanInput }): Promise<Plan> => {
      return toPlan(await api<PlanResponse>(`/plans/${encodeURIComponent(id)}`, { method: "PATCH", body: planRequest(input) }), userId!);
    },
    onMutate: async ({ id, input }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Plan[]>(key);
      queryClient.setQueryData<Plan[]>(key, (old) => old?.map((p) => (p.id === id ? { ...p, ...clean(input) } : p)));
      return { previous };
    },
    onError: (_error, _vars, context) => queryClient.setQueryData(key, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** 계획 삭제. 확인 창은 화면에서 띄운 뒤 부르세요 (FR-02-4). 목록에서 먼저 빼고 실패하면 되돌립니다. */
export function useDeletePlan() {
  const { key } = useUserKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api(`/plans/${encodeURIComponent(id)}`, { method: "DELETE" });
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Plan[]>(key);
      queryClient.setQueryData<Plan[]>(key, (old) => old?.filter((p) => p.id !== id));
      return { previous };
    },
    onError: (_error, _id, context) => queryClient.setQueryData(key, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** 온보딩 2단계: 계획·자격증을 DB 함수 하나로 한 번에 저장 (11/02). 중간에 실패하면 아무것도 저장되지 않아요 */
export function useSaveOnboardingPlans() {
  const { user } = useAuth();
  const userId = user?.id ?? "anonymous";
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { plans: PlanInput[]; certificates: OnboardingCertificateInput[] }) => {
      await api("/onboarding/plans", { method: "POST", body: onboardingRequest(input) });
    },
    // 홈에 쓰는 목록만 기다려 저장 전 데이터가 잠깐 보이지 않도록 해요.
    onSettled: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: planKeys.all(userId) }),
      queryClient.invalidateQueries({ queryKey: certificateKeys.mine(userId) }),
      queryClient.invalidateQueries({ queryKey: certificateKeys.all(userId) }),
    ]),
  });
}

/**
 * 계획 그만두기·다시 시작 (10/28). 지우지 않고 그만둔 날(stopped_at)만 저장해요.
 * 지난 기록과 지난 주 예보는 그대로, 그만둔 날 뒤로는 예보에서 빠져요. date 가 null 이면 다시 시작.
 */
export function useStopPlan() {
  const { userId, key } = useUserKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, date }: { id: string; date: string | null }): Promise<Plan> => {
      return toPlan(await api<PlanResponse>(`/plans/${encodeURIComponent(id)}/${date ? "stop" : "restart"}`, { method: "POST" }), userId!);
    },
    onMutate: async ({ id, date }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Plan[]>(key);
      queryClient.setQueryData<Plan[]>(key, (old) => old?.map((p) => (p.id === id ? { ...p, stopped_at: date } : p)));
      return { previous };
    },
    onError: (_error, _vars, context) => queryClient.setQueryData(key, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}
