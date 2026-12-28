import { describe, expect, it, vi, beforeEach } from "vitest";
const request = vi.hoisted(() => vi.fn());
const invalidateQueries = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api: request, ApiError: class ApiError extends Error { status = 404; } }));
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ user: { id: "7" } }) }));
vi.mock("@tanstack/react-query", () => ({ useMutation: (options: unknown) => options, useQuery: (options: unknown) => options, useQueryClient: () => ({ invalidateQueries }) }));
import { onboardingRequest, planRequest, toPlan, useCreatePlans, useSaveOnboardingPlans, type PlanInput } from "./api";
import { toCertificate, useCreateOwnCertificate, type CertificateResponse } from "../certificates/api";
import { applyStatus, calculateForecast, weekDates } from "../forecast/calc";

const plan: PlanInput = { title: " 공부 ", type: "activity", credits: null, load_level: "normal", start_week: 1, end_week: 3, start_date: null, end_date: null, hours_per_week: 4, priority: "normal", category_id: null, study_days: [2, 0, 2] };
const cert: CertificateResponse = { id: 23, name: "시험", round: "1회", applyStart: "2027-01-01", applyEnd: "2027-01-05", applyStartInferred: true, applyEndInferred: true, examDate: "2027-02-01", examEndDate: null, scheduleStatus: "estimated", registrationVerified: false, prepWeeks: 4, defaultStudyHours: 6, sourceUrl: null, custom: true };

describe("Spring API 연동", () => {
  beforeEach(() => { request.mockReset(); invalidateQueries.mockReset(); });
  it("계획과 온보딩 입력을 서버의 필드 및 숫자 ID로 변환한다", () => {
    expect(planRequest({ ...plan, type: "custom", category_id: "42" })).toMatchObject({ type: "custom", categoryId: 42 });
    expect(planRequest(plan)).toMatchObject({ title: "공부", startWeek: 1, studyDays: [0, 2], categoryId: null });
    expect(onboardingRequest({ plans: [plan], certificates: [{ certificate_id: "23", name: "시험", exam_date: null, prep_weeks: 4, study_hours: 6 }] }).certificates[0]).toMatchObject({ certificateId: 23, prepWeeks: 4, studyHours: 6 });
  });
  it("일괄 계획과 온보딩은 각각 서버에 한 번만 요청한다", async () => {
    const bulk = useCreatePlans() as unknown as { mutationFn: (p: PlanInput[]) => Promise<number> };
    expect(await bulk.mutationFn([plan, plan])).toBe(2);
    expect(request).toHaveBeenCalledWith("/plans/bulk", { method: "POST", body: { plans: [planRequest(plan), planRequest(plan)] } });
    request.mockClear();
    const save = useSaveOnboardingPlans() as unknown as { mutationFn: (p: { plans: PlanInput[]; certificates: never[] }) => Promise<void> };
    await save.mutationFn({ plans: [plan], certificates: [] });
    expect(request).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith("/onboarding/plans", { method: "POST", body: onboardingRequest({ plans: [plan], certificates: [] }) });
  });
  it("온보딩 저장 후 현재 사용자 계획과 자격증 갱신을 기다리고 다른 조회는 기다리지 않는다", async () => {
    const finish: Array<() => void> = [];
    invalidateQueries.mockImplementation(() => new Promise<void>((resolve) => finish.push(resolve)));
    const save = useSaveOnboardingPlans() as unknown as { onSettled: () => Promise<unknown> };
    let completed = false;
    const settled = save.onSettled().then(() => { completed = true; });
    expect(invalidateQueries.mock.calls).toEqual([
      [{ queryKey: ["plans", "7"] }],
      [{ queryKey: ["user_certificates", "7"] }],
      [{ queryKey: ["certificates", "7"] }],
    ]);
    finish[0]();
    finish[1]();
    await Promise.resolve();
    expect(completed).toBe(false);
    finish[2]();
    await settled;
    expect(completed).toBe(true);
  });
  it("직접 추가는 비어 있는 접수 날짜를 서버에 맡기고 선택도 중복 요청하지 않는다", async () => {
    request.mockResolvedValue({ certificateId: 23, certificate: cert, prepWeeks: 4, studyHours: 6 });
    const create = useCreateOwnCertificate() as unknown as { mutationFn: (input: object) => Promise<unknown> };
    await create.mutationFn({ name: " 시험 ", round: "1회", apply_start: "", apply_end: "", exam_date: "2027-02-01", prep_weeks: 4, study_hours: 6, source_url: null });
    expect(request).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith("/certificates/custom", expect.objectContaining({ body: expect.objectContaining({ applyStart: null, applyEnd: null }) }));
  });
  it("자동 입력된 접수일은 확정된 접수 기간으로 표시하지 않는다", () => {
    const mapped = toCertificate(cert, "7");
    expect(mapped).toMatchObject({ id: "23", owner_id: "7", apply_end_inferred: true });
    expect(applyStatus(mapped, "2027-01-02")).toBe("unknown");
  });
  it("중단 시각은 한국 날짜로 변환한다", () => {
    const mapped = toPlan({ id: 2, title: "계획", type: "activity", credits: null, loadLevel: "normal", startWeek: 1, endWeek: 3, hoursPerWeek: 4, startDate: null, endDate: null, priority: "normal", categoryId: null, noExam: false, examOnly: null, studyDays: [], stoppedAt: "2026-10-28T16:00:00Z", createdAt: "2026-10-01T00:00:00Z", updatedAt: "2026-10-28T16:00:00Z" }, "7");
    expect(mapped.stopped_at).toBe("2026-10-29");
    expect(mapped.updated_at).toBe("2026-10-28T16:00:00Z");
  });
  it("서버 수정 시각 이전의 학습량을 다음 주로 이월하지 않는다", () => {
    const mapped = toPlan({ id: 2, title: "운영체제", type: "class", credits: 3, loadLevel: "normal", startWeek: 1, endWeek: 16, hoursPerWeek: 3, startDate: null, endDate: null, priority: "normal", categoryId: null, noExam: true, examOnly: null, studyDays: [], stoppedAt: null, createdAt: "2026-09-01T00:00:00Z", updatedAt: "2026-10-28T01:00:00Z" }, "7");
    const forecast = calculateForecast({
      profile: { available_hours: 44, semester_start: "2026-09-01", midterm_week: 8, final_week: 15, daily_hours: [7, 7, 7, 7, 7, 5, 4], study_style: "steady" },
      plans: [mapped], userCertificates: [], certificates: [],
      logs: Array.from({ length: 8 }, (_, i) => ({ plan_id: "2", date: weekDates(i + 1, "2026-09-01")[0], hours: 6 })),
    });
    expect(forecast.weeks.map((w) => w.items[0]?.hours ?? 0).slice(8)).toEqual([3, 3, 3, 3, 3, 3, 3, 3]);
  });

});
