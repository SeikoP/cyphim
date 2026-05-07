import type { Session, User } from "@supabase/supabase-js";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { supabase } from "../lib/supabase";
import { setActiveStorageUserId } from "../runtime/storage/user-scope";
import { startWatchHistoryRealtimeSync, stopWatchHistoryRealtimeSync, migrateGuestLibraryToAccount } from "../services/cloud";
import { startCloudLibraryFallbackSync, stopCloudLibraryFallbackSync, syncCloudLibraryNow } from "../services/cloud-sync-scheduler";
import { setCloudSessionUserId } from "../services/cloud-session";
import { clearWatchHistorySyncStatus } from "../services/watch-history-sync-status";
import { migrateGuestNotificationPrefsToAccount } from "../services/notification-prefs";
import { migrateGuestUserSettingsToAccount } from "../services/user-settings";
import { migrateGuestWatchlistsToAccount } from "../services/watchlists";

interface AuthResult {
  error: string | null;
  requiresConfirmation?: boolean;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signInWithEmail: (email: string, password: string) => Promise<string | null>;
  signUpWithEmail: (email: string, password: string) => Promise<AuthResult>;
  resendConfirmationEmail: (email: string) => Promise<string | null>;
  signInWithGoogle: (redirectTo?: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function reportAuthSideEffectError(label: string, error: unknown): void {
  console.warn(`[auth] ${label} failed`, error);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession()
      .then(({ data }) => {
        setSession(data.session);
        setActiveStorageUserId(data.session?.user?.id || null);
        setCloudSessionUserId(data.session?.user?.id || null);
      })
      .catch(() => {
        setSession(null);
        setActiveStorageUserId(null);
        setCloudSessionUserId(null);
      })
      .finally(() => setLoading(false));

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setActiveStorageUserId(newSession?.user?.id || null);
      setCloudSessionUserId(newSession?.user?.id || null);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user?.id) {
      stopCloudLibraryFallbackSync();
      stopWatchHistoryRealtimeSync();
      setCloudSessionUserId(null);
      clearWatchHistorySyncStatus();
      return;
    }

    const userId = session.user.id;
    setCloudSessionUserId(userId);

    migrateGuestLibraryToAccount(userId).catch((error) => {
      reportAuthSideEffectError("migrate guest library", error);
    });
    try {
      migrateGuestUserSettingsToAccount(userId);
      migrateGuestNotificationPrefsToAccount(userId);
      migrateGuestWatchlistsToAccount(userId);
    } catch (error) {
      reportAuthSideEffectError("migrate guest local data", error);
    }

    // Sync ngay khi đăng nhập
    syncCloudLibraryNow({ includeUserSettings: true, userId }).catch(() => {
      // Không chặn trải nghiệm nếu sync cloud thất bại.
    });

    // Bật kênh realtime để đồng bộ progress giữa nhiều thiết bị gần như tức thì.
    startWatchHistoryRealtimeSync(userId).catch(() => {
      // Không chặn UX nếu realtime setup lỗi.
    });

    // Fallback nền thưa hơn để giảm Auth/DB request khi realtime vẫn hoạt động.
    startCloudLibraryFallbackSync({ includeUserSettings: false, userId });

    return () => {
      stopCloudLibraryFallbackSync();
      stopWatchHistoryRealtimeSync();
    };
  }, [session?.user?.id]);

  async function signInWithEmail(email: string, password: string): Promise<string | null> {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return error ? error.message : null;
    } catch (error) {
      return error instanceof Error ? error.message : "Không thể đăng nhập bằng email lúc này.";
    }
  }

  async function signUpWithEmail(email: string, password: string): Promise<AuthResult> {
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin }
      });
      return {
        error: error ? error.message : null,
        requiresConfirmation: !data.session,
      };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : "Không thể đăng ký lúc này.",
      };
    }
  }

  async function resendConfirmationEmail(email: string): Promise<string | null> {
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: window.location.origin }
      });
      return error ? error.message : null;
    } catch (error) {
      return error instanceof Error ? error.message : "Không thể gửi lại email xác thực lúc này.";
    }
  }

  async function signInWithGoogle(redirectTo?: string): Promise<string | null> {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: redirectTo || window.location.origin },
      });
      return error ? error.message : null;
    } catch (error) {
      return error instanceof Error ? error.message : "Không thể mở đăng nhập Google lúc này.";
    }
  }

  async function signOut(): Promise<void> {
    await supabase.auth.signOut();
    clearWatchHistorySyncStatus();
  }

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        session,
        loading,
        signInWithEmail,
        signUpWithEmail,
        resendConfirmationEmail,
        signInWithGoogle,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
