// Google 로그인 (Authorization Code + PKCE). 1차에서는 supabase-js 가 대신 하던 일이에요.
//   1) startGoogleLogin : 비밀 값을 만들어 두고 Google 로 이동
//   2) finishGoogleLogin: /auth/callback 으로 돌아오면 code 를 서버에 보내 로그인
import { signIn } from "@/lib/api";

const CALLBACK_PATH = "/auth/callback";
const VERIFIER_KEY = "hakgi:pkceVerifier";
const STATE_KEY = "hakgi:oauthState";

const redirectUri = () => `${window.location.origin}${CALLBACK_PATH}`;
export const isGoogleCallback = () => window.location.pathname === CALLBACK_PATH;

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const randomString = (byteLength: number) => base64url(crypto.getRandomValues(new Uint8Array(byteLength)));

/** Google 로그인 화면으로 이동 */
export async function startGoogleLogin(): Promise<void> {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  if (!clientId) throw new Error("VITE_GOOGLE_CLIENT_ID 가 없습니다. .env.local 을 확인하세요.");

  // verifier: 이 브라우저만 아는 값. Google 에는 해시만 보내서, 누가 code 를 가로채도 로그인할 수 없음
  const verifier = randomString(32);
  // state: 돌아온 요청이 내가 시작한 로그인인지 확인하는 값
  const state = randomString(16);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);

  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: "openid email profile",
    code_challenge: base64url(new Uint8Array(hash)),
    code_challenge_method: "S256",
    state,
  });
  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}

/** Google 에서 돌아왔으면 로그인을 마쳐요. 내가 시작한 로그인이 아니면 아무것도 안 하고 false */
export async function finishGoogleLogin(): Promise<boolean> {
  if (!isGoogleCallback()) return false;
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  const state = sessionStorage.getItem(STATE_KEY);
  // 한 번만 쓰는 값이라 바로 지움
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  if (!code || !verifier || !state || params.get("state") !== state) return false;

  await signIn("/auth/google", { code, codeVerifier: verifier, redirectUri: redirectUri() });
  return true;
}
