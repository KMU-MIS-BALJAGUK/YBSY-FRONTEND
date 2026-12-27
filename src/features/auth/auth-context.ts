import { createContext, useContext } from "react";

/** error: 서버에 연결하지 못해서 로그인했는지 알 수 없음 */
export type AuthStatus = "loading" | "authenticated" | "unauthenticated" | "error";

export type AuthUser = { id: string; email: string };

export type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  /** 로그인을 마치지 못한 이유 */
  error: unknown;
  /** 로그인 API 가 성공한 뒤 부르면 사용자 정보를 불러와 로그인 상태로 바꿔요 */
  completeSignIn: () => Promise<void>;
  /** status 가 error 일 때 다시 시도 */
  retry: () => void;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth는 <AuthProvider> 안에서만 쓸 수 있습니다.");
  return ctx;
}
