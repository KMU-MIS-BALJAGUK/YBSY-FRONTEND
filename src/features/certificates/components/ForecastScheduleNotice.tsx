import type { Certificate, UserCertificate } from "@/types/database";
import { isProvisionalExam, provisionalExamNotice } from "../display";

type ForecastSchedule = Pick<Certificate, "id" | "name" | "exam_date"> & Partial<Pick<Certificate, "schedule_status" | "exam_end_date" | "owner_id">>;

type Props = {
  certificates: ForecastSchedule[];
  selections: Pick<UserCertificate, "certificate_id">[];
};

/** 예보에 쓰인 미확정 회차의 계산 기준을 실제 시험일과 구분한다. */
export function ForecastScheduleNotice({ certificates, selections }: Props) {
  const selected = new Set(selections.map((s) => s.certificate_id));
  const seen = new Set<string>();
  const provisional = certificates.filter((c) => {
    if (c.owner_id || !selected.has(c.id) || seen.has(c.id) || !isProvisionalExam(c)) return false;
    seen.add(c.id);
    return true;
  });
  if (!provisional.length) return null;
  return (
    <div className="rounded-xl border border-border bg-card p-3 text-[13px] text-muted-foreground" aria-label="자격증 예보 기준">
      {provisional.map((c) => <p key={c.id}>{c.name}: {provisionalExamNotice(c)}</p>)}
    </div>
  );
}
