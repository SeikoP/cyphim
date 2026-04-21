function getEnv(name: string): string {
  const value = import.meta.env[name as keyof ImportMetaEnv];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Thiếu biến môi trường bắt buộc: ${name}`);
  }
  return value.trim();
}

export function getRequiredEnv(name: string): string {
  return getEnv(name);
}

export function validateAppEnv(): void {
  getEnv("VITE_API_BASE_URL");
  getEnv("VITE_SUPABASE_URL");
  getEnv("VITE_SUPABASE_ANON_KEY");
}
