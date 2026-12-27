// 온보딩 2단계 저장 오류 문구 (DB 호출 없음)

/** DB 함수 save_onboarding_plans 오류를 화면 문장으로. 실패하면 아무것도 저장되지 않아요 */
export function toOnboardingSaveMessage(error: unknown): string {
  const nothingSaved = "아무것도 저장되지 않았으니 고친 뒤 다시 눌러 주세요.";
  if (error instanceof TypeError) return "서버 응답을 확인하지 못했어요. 다시 저장하기 전에 계획과 자격증 목록에서 저장 여부를 확인해 주세요.";
  const { code, message = "" } = (error ?? {}) as { code?: string; message?: string };
  if (code === "P0030" || code === "PLAN_LIMIT_EXCEEDED") return `계획은 30개까지 넣을 수 있어요. ${nothingSaved}`;
  if (code === "P0033" || code === "CERTIFICATE_OWN_LIMIT_EXCEEDED") return `자격증은 20개까지 직접 추가할 수 있어요. ${nothingSaved}`;
  if (code === "P0043" || code === "CERTIFICATE_REGISTRATION_CLOSED") return `접수가 끝난 자격증 회차가 있어요. 빼거나 다른 회차를 골라 주세요. ${nothingSaved}`;
  if (code === "PLAN_TITLE_DUPLICATED") return `같은 이름의 계획이 있어요. 이름을 바꿔 주세요. ${nothingSaved}`;
  if (code === "CERTIFICATE_ALREADY_SELECTED") return `이미 선택한 자격증 회차가 있어요. ${nothingSaved}`;
  if (code === "INVALID_INPUT" || code === "PLAN_INVALID_PERIOD" || code === "PLAN_INVALID_CLASS_OPTION") return `입력한 계획과 자격증 내용을 확인해 주세요. ${nothingSaved}`;
  if (code === "23514") {
    return message.includes("certificates")
      ? `자격증의 준비 기간은 1~16주, 한 주 공부 시간은 1~40시간이에요. ${nothingSaved}`
      : `계획 내용을 확인해 주세요 (이름 1~30자, 시간 0.5~60, 학점 1~12). ${nothingSaved}`;
  }
  return "저장 결과를 확인하지 못했어요. 다시 저장하기 전에 계획과 자격증 목록에서 저장 여부를 확인해 주세요.";
}
