import { supabase } from "../lib/supabase";
import { isSupabaseConfigured } from "../lib/supabase-config";

let cachedCloudUserId: string | null = null;

export function setCloudSessionUserId(userId: string | null | undefined): void {
  cachedCloudUserId = userId || null;
}

export function getCachedCloudUserId(): string | null {
  return cachedCloudUserId;
}

function isMissingAuthSessionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const message = "message" in error && typeof error.message === "string" ? error.message : "";
  const name = "name" in error && typeof error.name === "string" ? error.name : "";
  return name === "AuthSessionMissingError" || message.toLowerCase().includes("auth session missing");
}

export async function resolveCloudUserId(options: { userId?: string } = {}): Promise<string | null> {
  if (options.userId) return options.userId;
  if (cachedCloudUserId) return cachedCloudUserId;
  // Thiếu cấu hình Supabase: không gọi mạng tới host placeholder.
  if (!isSupabaseConfigured) return null;

  const { data, error } = await supabase.auth.getUser();
  if (isMissingAuthSessionError(error)) return null;
  if (error) throw error;

  return data.user?.id || null;
}
