import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { toCertificate, type CertificateResponse } from "@/features/certificates/api";
import { examLabel } from "@/features/certificates/display";
import { calculateForecast, certificatePrepRange } from "./calc";
import { certificateEvents } from "./calendar-events";
import { nextCertificateExam } from "./outlook";
import { ForecastTiles } from "./components/ForecastTiles";
import { ForecastCalendar } from "./components/ForecastCalendar";

const userRow: CertificateResponse = {
  id: 51, name: "직접 추가 시험", round: "1회", applyStart: "2027-01-20", applyEnd: "2027-01-25",
  applyStartInferred: false, applyEndInferred: false, examDate: "2027-02-12", examEndDate: null,
  scheduleStatus: "unverified", registrationVerified: false, prepWeeks: 4, defaultStudyHours: 6,
  sourceUrl: null, custom: true,
};
const mine = [{ certificate_id: "51" }];
const personal = toCertificate(userRow, "7");
const forecast = calculateForecast({
  profile: { available_hours: 30, semester_start: "2027-01-04", midterm_week: 8, final_week: 15, daily_hours: [4, 4, 4, 4, 4, 5, 5], study_style: "steady" },
  plans: [], userCertificates: [], certificates: [],
});

describe("직접 입력한 자격증 시험", () => {
  it("홈에는 입력 날짜 기준 D-day와 직접 입력임을 함께 표시한다", () => {
    const next = nextCertificateExam(mine, [personal], "2027-02-01");
    expect(next).toEqual({ name: "직접 추가 시험", days: 11, userEntered: true, examDate: "2027-02-12" });
    const html = renderToStaticMarkup(<ForecastTiles forecast={forecast} week={5} nextExam={next} nextSemesterExam={null} nextDeadline={null} />);
    expect(html).toContain("직접 추가 시험 D-11 (직접 입력: 2027-02-12)");
    expect(examLabel(personal.exam_date, certificatePrepRange(personal.exam_date, 4, "2027-01-04"), "2027-02-01", personal)).toBe("시험 2027-02-12 (직접 입력 · D-11)");
    expect(nextCertificateExam(mine, [personal], "2027-02-12")?.days).toBe(0);
    expect(nextCertificateExam(mine, [personal], "2027-02-13")).toBeNull();
  });

  it("달력의 목록과 날짜 접근성 이름에 직접 입력 시험일을 표시한다", () => {
    const events = certificateEvents([personal]);
    expect(events).toContainEqual(expect.objectContaining({ kind: "exam", date: "2027-02-12", userEntered: true }));
    const html = renderToStaticMarkup(<MemoryRouter><ForecastCalendar forecast={forecast} input={null} semesterStart="2027-01-04" midtermWeek={8} finalWeek={15} today="2027-02-01" currentWeek={5} selectedWeek={5} onSelectWeek={() => {}} events={events} /></MemoryRouter>);
    expect(html).toContain("시험(직접 입력)");
    expect(html).toContain("시험 (직접 입력 · D-11)");
  });

  it("긴 이름과 회차도 월별 목록에서 직접 입력 표시와 D-day까지 줄바꿈할 수 있다", () => {
    const long = toCertificate({ ...userRow, name: "긴자격증이름".repeat(5), round: "긴회차이름".repeat(5) }, "7");
    const events = certificateEvents([long]);
    const html = renderToStaticMarkup(<MemoryRouter><ForecastCalendar forecast={forecast} input={null} semesterStart="2027-01-04" midtermWeek={8} finalWeek={15} today="2027-02-01" currentWeek={5} selectedWeek={5} onSelectWeek={() => {}} events={events} /></MemoryRouter>);
    const monthly = html.match(/<section aria-label="2월 자격증 일정"[\s\S]*?<\/section>/)?.[0];
    expect(monthly).toBeDefined();
    expect(monthly).toContain(long.name);
    expect(monthly).toContain(long.round);
    expect(monthly).toContain("시험 (직접 입력 · D-11)");
    expect(monthly).toContain('class="min-w-0 flex-1 break-all"');
    expect(monthly).not.toContain("truncate");
  });

  it("선택하지 않은 회차와 미확정 공용 시험일은 확정 D-day와 달력에서 제외한다", () => {
    const publicUnverified = toCertificate({ ...userRow, id: 52, name: "공용 미확정", custom: false }, "7");
    expect(nextCertificateExam([], [personal], "2027-02-01")).toBeNull();
    expect(nextCertificateExam([{ certificate_id: "52" }], [publicUnverified], "2027-02-01")).toBeNull();
    expect(certificateEvents([publicUnverified]).some((e) => e.kind === "exam")).toBe(false);
    const publicVerified = toCertificate({ ...userRow, id: 53, name: "공용 확정", custom: false, scheduleStatus: "verified", registrationVerified: true }, "7");
    expect(nextCertificateExam([{ certificate_id: "53" }], [publicVerified], "2027-02-01")).toEqual({ name: "공용 확정", days: 11 });
    expect(certificateEvents([publicVerified]).find((e) => e.kind === "exam")?.userEntered).toBeUndefined();
  });
});
