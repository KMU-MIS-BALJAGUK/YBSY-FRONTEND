import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { certificatePrepRange } from "@/features/forecast/calc";
import type { Certificate } from "@/types/database";
import { examLabel, examScheduleText, isProvisionalExam, prepSentence } from "./display";
import { CatalogQuickPick } from "./components/CatalogQuickPick";
import { PrepTimeline } from "./components/PrepTimeline";
import { ForecastScheduleNotice } from "./components/ForecastScheduleNotice";

const base: Certificate = {
  id: "1", name: "정보처리기사", round: "1회", owner_id: null,
  apply_start: "2027-01-18", apply_end: "2027-01-21", exam_date: "2027-02-12", exam_end_date: "2027-03-02",
  schedule_status: "unverified", registration_verified: true,
  prep_weeks: 4, default_study_hours: 6, source_url: null,
};
const start = "2027-01-04";
const range = certificatePrepRange(base.exam_date, 4, start);

describe("미확정 자격증 시험 기간 표시", () => {
  it("온보딩 회차 목록에 시작일과 종료일, 확인 필요를 함께 보여준다", () => {
    const html = renderToStaticMarkup(<CatalogQuickPick certificates={[base]} today="2027-01-18" pickedIds={new Set()} onPick={() => {}} onWriteOwn={() => {}} onClose={() => {}} />);
    expect(html).toContain("시험 기간 2027-02-12~2027-03-02 (일정 확인 필요)");
    expect(html).toContain("접수 마감 1/21 (D-3)");
  });
  it("선택된 회차도 동일한 기간과 계산 기준을 보여준다", () => {
    expect(examScheduleText(base)).toBe("시험 기간 2027-02-12~2027-03-02 (일정 확인 필요)");
    expect(examLabel(base.exam_date, range, "2027-01-18", base)).toBe(examScheduleText(base));
    const text = prepSentence(range, 6, 2, base);
    expect(text).toContain("시험 기간의 시작일 2027-02-12 기준으로 계산");
    expect(text).not.toContain("주차 시험까지");
  });
  it("주차 막대와 스크린리더가 확정 시험 주차가 아닌 예보 기준을 알려준다", () => {
    const html = renderToStaticMarkup(<PrepTimeline range={range} currentWeek={2} provisional={isProvisionalExam(base)} />);
    expect(html).toContain("예보 기준 6주차");
    expect(html).not.toContain("시험 6주차");
    expect(renderToStaticMarkup(<PrepTimeline range={range} currentWeek={2} />)).toContain("시험 6주차");
  });
  it("예상 단일일과 공식 기간은 확정된 개인 시험일로 단정하지 않는다", () => {
    expect(examScheduleText({ exam_date: "2027-02-12", schedule_status: "estimated" })).toContain("예상 일정 · 확인 필요");
    expect(examScheduleText({ exam_date: "2027-02-12", exam_end_date: "2027-03-02", schedule_status: "verified" })).toContain("개별 시험일 확인 필요");
    expect(isProvisionalExam({ exam_date: "2027-02-12", schedule_status: "verified" })).toBe(false);
  });
  it("학기 밖인 경우도 시작일을 기준으로 한 임시 계산임을 알린다", () => {
    const outside = certificatePrepRange(base.exam_date, 4, "2027-09-01");
    expect(prepSentence(outside, 6, null, base)).toContain("이 기준으로 계산한 준비 기간이 학기 밖");
  });
  it("예보 화면에는 실제로 선택된 미확정 회차의 계산 기준만 한 번 보여준다", () => {
    const html = renderToStaticMarkup(<ForecastScheduleNotice certificates={[base, base]} selections={[{ certificate_id: "1" }]} />);
    expect(html).toContain("정보처리기사: 예보는 시험 기간의 시작일 2027-02-12 기준");
    expect(html.match(/정보처리기사/g)).toHaveLength(1);
    expect(renderToStaticMarkup(<ForecastScheduleNotice certificates={[base]} selections={[]} />)).toBe("");
    expect(renderToStaticMarkup(<ForecastScheduleNotice certificates={[{ ...base, owner_id: "user", exam_end_date: null }]} selections={[{ certificate_id: "1" }]} />)).toBe("");
    expect(renderToStaticMarkup(<ForecastScheduleNotice certificates={[{ ...base, schedule_status: "verified", exam_end_date: null }]} selections={[{ certificate_id: "1" }]} />)).toBe("");
  });

});
