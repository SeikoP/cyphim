function getEnv(name: string): string {
  const value = import.meta.env[name as keyof ImportMetaEnv];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Thiếu biến môi trường bắt buộc: ${name}`);
  }
  return value.trim();
}

export function getOptionalEnv(name: string): string | undefined {
  const value = import.meta.env[name as keyof ImportMetaEnv];
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

export const REQUIRED_APP_ENV_KEYS = [
  "VITE_API_BASE_URL",
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_ANON_KEY"
] as const;

export function getRequiredEnv(name: string): string {
  return getEnv(name);
}

export function validateAppEnv(): void {
  const missing = getMissingEnvKeys();

  if (missing.length > 0) {
    throw new Error(
      `Thiếu biến môi trường bắt buộc: ${missing.join(", ")}. ` +
      "Hãy cấu hình các biến này trong .env hoặc GitHub Secrets trước khi build."
    );
  }
}

export function getMissingEnvKeys(): string[] {
  const missing: string[] = [];
  for (const key of REQUIRED_APP_ENV_KEYS) {
    const value = import.meta.env[key as keyof ImportMetaEnv];
    if (typeof value !== "string" || !value.trim()) {
      missing.push(key);
    }
  }
  return missing;
}
