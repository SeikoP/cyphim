import { getOptionalEnv } from "./env";

export const CONFIGURED_SUPABASE_URL = getOptionalEnv("VITE_SUPABASE_URL");
export const CONFIGURED_SUPABASE_ANON_KEY = getOptionalEnv("VITE_SUPABASE_ANON_KEY");

// Khi thiếu cấu hình, client vẫn được tạo bằng placeholder để app không crash, nhưng cloud phải bị bỏ qua.
export const isSupabaseConfigured = Boolean(CONFIGURED_SUPABASE_URL && CONFIGURED_SUPABASE_ANON_KEY);
