import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { toCertificate, type CertificateResponse } from "@/features/certificates/api";
import { applyBadge } from "@/features/certificates/display";
import { applyStatus, upcomingDeadlines } from "./calc";
import { DeadlineBanner } from "./components/DeadlineBanner";

const response: CertificateResponse = {
  id: 17, name: "자격시험", round: "1회", applyStart: "2027-01-18", applyEnd: "2027-01-21",
  applyStartInferred: true, applyEndInferred: false, examDate: "2027-02-12", examEndDate: null,
  scheduleStatus: "verified", registrationVerified: false, prepWeeks: 4, defaultStudyHours: 6,
  sourceUrl: null, custom: true,
};
const mine = [{ certificate_id: "17" }];
const TODAY = "2027-01-18";

function alerts(row: CertificateResponse) {
  return upcomingDeadlines(mine, [toCertificate(row, "7")], TODAY);
}

describe("접수 마감과 시험 일정의 출처", () => {
  it("마감일만 직접 입력했으면 시작일이 자동으로 채워져도 마감 알림과 D-day를 보여준다", () => {
    const certificate = toCertificate(response, "7");
    const status = applyStatus(certificate, TODAY);
    expect(status).toBe("unknown"); // 시작일은 알 수 없으므로 접수 중이라고 단정하지 않는다.
    expect(applyBadge(certificate, status, TODAY).label).toBe("접수 마감 D-3");
    expect(alerts(response)).toMatchObject([{ apply_dday: 3, status: "unknown" }]);
    expect(alerts({ ...response, applyEnd: TODAY })).toMatchObject([{ apply_dday: 0 }]);
    expect(alerts({ ...response, applyEnd: "2027-01-17" })).toEqual([]);
  });

  it("자동 채움·출처 미상 마감일과 확인되지 않은 공용 접수 기간은 알리지 않는다", () => {
    expect(alerts({ ...response, applyEndInferred: true })).toEqual([]);
    expect(alerts({ ...response, applyEndInferred: null })).toEqual([]);
    expect(alerts({ ...response, custom: false, registrationVerified: false, applyEndInferred: false })).toEqual([]);
    expect(alerts({ ...response, custom: false, registrationVerified: true, applyStartInferred: null, applyEndInferred: null })).toHaveLength(1);
  });

  it("확정된 접수 마감 배너에는 미확정 시험일을 확정 주차로 쓰지 않는다", () => {
    const row: CertificateResponse = { ...response, custom: false, registrationVerified: true,
      applyStartInferred: null, applyEndInferred: null, scheduleStatus: "unverified", examEndDate: "2027-03-02" };
    const html = renderToStaticMarkup(<DeadlineBanner deadlines={alerts(row)} semesterStart="2027-01-04" />);
    expect(html).toContain("접수 마감 D-3");
    expect(html).toContain("시험 일정 확인 필요");
    expect(html).not.toMatch(/시험은 \d+주차/);
  });

  it("예상 일정과 확정된 단일 시험·기간을 구분해 보여준다", () => {
    const display = (row: CertificateResponse) => renderToStaticMarkup(<DeadlineBanner deadlines={alerts(row)} semesterStart="2027-01-04" />);
    expect(display({ ...response, scheduleStatus: "estimated" })).toContain("시험 일정 예상 · 확인 필요");
    expect(display(response)).toContain("시험은 6주차");
    expect(display({ ...response, examEndDate: "2027-02-20" })).toContain("시험 기간 2027-02-12~2027-02-20");
  });
});
