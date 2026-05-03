import { supabase } from "../lib/supabase";

let cachedCloudUserId: string | null = null;

export function setCloudSessionUserId(userId: string | null | undefined): void {
  cachedCloudUserId = userId || null;
}

export function getCachedCloudUserId(): string | null {
  return cachedCloudUserId;
}

export async function resolveCloudUserId(options: { userId?: string } = {}): Promise<string | null> {
  if (options.userId) return options.userId;
  if (cachedCloudUserId) return cachedCloudUserId;

  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;

  return data.user?.id || null;
}
