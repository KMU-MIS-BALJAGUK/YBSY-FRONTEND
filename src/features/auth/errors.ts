import { ApiError } from "@/lib/api";

/** 로그인·로그아웃 오류를 사용자에게 보여줄 한국어 문장으로 바꿉니다. */
export function toAuthMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "AUTH_GOOGLE_FAILED":
        return "로그인 정보가 만료되었거나 다른 브라우저에서 열렸어요. 로그인 화면에서 다시 시도하세요.";
      case "AUTH_GOOGLE_EMAIL_NOT_VERIFIED":
        return "이메일 인증을 마친 Google 계정으로 로그인하세요.";
      case "AUTH_EMAIL_ALREADY_USED":
        return "같은 이메일을 쓰는 다른 계정이 이미 있어요. 처음 가입한 Google 계정으로 로그인하세요.";
      case "AUTH_GOOGLE_UNAVAILABLE":
        return "지금은 Google 로그인을 쓸 수 없어요. 잠시 뒤 다시 시도하세요.";
      case "AUTH_REFRESH_TOKEN_INVALID":
      case "UNAUTHORIZED":
        return "로그인이 만료되었어요. 다시 로그인하세요.";
    }
  }
  if (error instanceof TypeError) {
    return "서버에 연결하지 못했어요. 인터넷 연결을 확인하세요.";
  }
  return "로그인하지 못했어요. 잠시 뒤 다시 시도하세요.";
}
