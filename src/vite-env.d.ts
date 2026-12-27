/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Spring 서버 주소. 로컬은 비워 두면 http://localhost:8080 */
  readonly VITE_API_BASE_URL?: string;
  /** Google OAuth 클라이언트 ID (공개 값). 서버의 GOOGLE_CLIENT_ID 와 같은 값 */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** "true"면 로그인 화면에 데모 계정 로그인 버튼 표시 (로컬·프리뷰 전용) */
  readonly VITE_DEMO_LOGIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** 데모 로그인 버튼을 켤지 (빌드 때 정해짐, vite.config.ts). Vercel 운영 배포에서는 항상 false */
declare const __DEMO_LOGIN__: boolean;
