import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/**
 * ⚠️ 없앨 파일. Spring 서버로 아직 옮기지 않은 기능(계획·자격증·기록·AI 등)이 오류 없이 빌드되도록만 남겨 둬요.
 * 로그인은 이미 Spring 서버로 옮겨서, 이 클라이언트로는 데이터를 읽거나 쓸 수 없어요.
 * 새 코드는 src/lib/api.ts 를 쓰세요 (docs/SPRING_API.md). 모두 옮기면 이 파일과 @supabase/supabase-js 를 지워요.
 */
export const supabase = createClient<Database>("http://supabase.invalid", "not-used", {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
