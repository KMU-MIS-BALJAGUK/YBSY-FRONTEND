// 서버 응답(camelCase) ↔ 화면이 쓰는 모양(Profile·Semester, snake_case) 바꾸기. 서버 호출 없음
import type { Profile, Semester } from "@/types/database";

/** GET /me */
export interface MeResponse {
  id: number;
  email: string;
  displayName: string | null;
  privacyAgreedAt: string | null;
  demo: boolean;
  onboardingCompleted: boolean;
}

const HOUR_KEYS = ["monHours", "tueHours", "wedHours", "thuHours", "friHours", "satHours", "sunHours"] as const;
type HourKey = (typeof HOUR_KEYS)[number];

/** GET /semesters 의 한 줄 */
export type SemesterResponse = {
  id: number;
  semesterStart: string | null;
  midtermWeek: number;
  finalWeek: number;
  studyStyle: string;
  current: boolean;
} & Record<HourKey, number | null>;

/** PUT /semesters/current. 모든 칸이 필수예요 */
export type SemesterSettingsRequest = {
  semesterStart: string;
  midtermWeek: number;
  finalWeek: number;
  studyStyle: string;
} & Record<HourKey, number>;

/** 요일별 시간 [월~일]. 하나라도 비어 있으면 아직 설정 전이라 null */
function dailyHoursOf(semester: SemesterResponse): number[] | null {
  const hours = HOUR_KEYS.map((key) => semester[key]);
  return hours.every((h) => h !== null) ? hours : null;
}
const sum = (hours: number[] | null) => hours?.reduce((a, b) => a + b, 0) ?? null;

export function toSemester(semester: SemesterResponse): Semester {
  const daily = dailyHoursOf(semester);
  return {
    id: String(semester.id),
    semester_start: semester.semesterStart,
    midterm_week: semester.midtermWeek,
    final_week: semester.finalWeek,
    study_style: semester.studyStyle,
    daily_hours: daily,
    available_hours: sum(daily),
  };
}

/** 1차의 profiles 한 줄 = 내 정보(/me) + 지금 학기 설정(/semesters) */
export function toProfile(me: MeResponse, semesters: SemesterResponse[]): Profile {
  const current = semesters.find((s) => s.current);
  if (!current) throw new Error("지금 학기를 찾지 못했어요.");
  const { id, ...settings } = toSemester(current);
  return {
    user_id: String(me.id),
    display_name: me.displayName,
    privacy_agreed_at: me.privacyAgreedAt,
    current_semester_id: id,
    ...settings,
  };
}

export type SemesterSettings = Pick<Profile, "semester_start" | "midterm_week" | "final_week" | "study_style" | "daily_hours">;

/** 저장할 학기 설정을 서버 모양으로. 개강일이나 시간이 비어 있으면 저장할 수 없어요 */
export function toSettingsRequest(settings: SemesterSettings): SemesterSettingsRequest {
  const { semester_start, daily_hours } = settings;
  if (!semester_start || daily_hours?.length !== 7) throw new Error("개강일과 요일별 시간이 필요해요.");
  return {
    semesterStart: semester_start,
    midtermWeek: settings.midterm_week,
    finalWeek: settings.final_week,
    studyStyle: settings.study_style,
    ...(Object.fromEntries(HOUR_KEYS.map((key, i) => [key, daily_hours[i]])) as Record<HourKey, number>),
  };
}
