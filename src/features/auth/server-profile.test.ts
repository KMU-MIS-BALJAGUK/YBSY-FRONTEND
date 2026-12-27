import { describe, expect, it } from "vitest";
import { isOnboardingDone } from "./onboarding";
import { toProfile, toSettingsRequest, type MeResponse, type SemesterResponse } from "./server-profile";

const me: MeResponse = { id: 42, email: "a@hakgi.test", displayName: "김예보", privacyAgreedAt: "2026-12-01T00:00:00Z", demo: true, onboardingCompleted: true };
const semester: SemesterResponse = {
  id: 7, semesterStart: "2026-09-01", midtermWeek: 8, finalWeek: 15, studyStyle: "cram", current: true,
  monHours: 1, tueHours: 2, wedHours: 3, thuHours: 4, friHours: 5, satHours: 6, sunHours: 0,
};
const draft: SemesterResponse = {
  ...semester, id: 8, semesterStart: null, current: false,
  monHours: null, tueHours: null, wedHours: null, thuHours: null, friHours: null, satHours: null, sunHours: null,
};

describe("서버 응답 ↔ 화면 프로필", () => {
  it("내 정보와 지금 학기를 합치고, 요일별 시간의 합계를 채운다", () => {
    expect(toProfile(me, [draft, semester])).toEqual({
      user_id: "42", display_name: "김예보", privacy_agreed_at: "2026-12-01T00:00:00Z", current_semester_id: "7",
      semester_start: "2026-09-01", midterm_week: 8, final_week: 15, study_style: "cram", daily_hours: [1, 2, 3, 4, 5, 6, 0], available_hours: 21,
    });
  });

  it("설정 중인 학기면 시간이 null 이라 온보딩으로 간다", () => {
    const profile = toProfile(me, [{ ...semester, current: false }, { ...draft, current: true }]);
    expect(profile).toMatchObject({ daily_hours: null, available_hours: null });
    expect(isOnboardingDone(profile)).toBe(false);
  });

  it("저장할 때 월~일 순서대로 서버 이름에 넣는다", () => {
    const { id: _id, current: _current, ...expected } = semester;
    expect(toSettingsRequest(toProfile(me, [semester]))).toEqual(expected);
    expect(() => toSettingsRequest({ ...toProfile(me, [semester]), semester_start: null })).toThrow();
  });
});
