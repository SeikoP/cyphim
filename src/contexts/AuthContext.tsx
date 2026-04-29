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
import { startWatchHistoryRealtimeSync, stopWatchHistoryRealtimeSync, syncCloudLibrary, migrateGuestLibraryToAccount } from "../services/cloud";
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
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setActiveStorageUserId(data.session?.user?.id || null);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setActiveStorageUserId(newSession?.user?.id || null);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user?.id) {
      stopWatchHistoryRealtimeSync();
      clearWatchHistorySyncStatus();
      return;
    }

    migrateGuestLibraryToAccount(session.user.id);
    migrateGuestUserSettingsToAccount(session.user.id);
    migrateGuestNotificationPrefsToAccount(session.user.id);
    migrateGuestWatchlistsToAccount(session.user.id);

    // Sync ngay khi đăng nhập
    syncCloudLibrary({ includeUserSettings: true }).catch(() => {
      // Không chặn trải nghiệm nếu sync cloud thất bại.
    });

    // Bật kênh realtime để đồng bộ progress giữa nhiều thiết bị gần như tức thì.
    startWatchHistoryRealtimeSync().catch(() => {
      // Không chặn UX nếu realtime setup lỗi.
    });

    // Setup periodic sync như đường fallback nếu realtime bị gián đoạn.
    const intervalId = setInterval(() => {
      syncCloudLibrary({ includeUserSettings: false }).catch(() => { });
    }, 10000);

    return () => {
      clearInterval(intervalId);
      stopWatchHistoryRealtimeSync();
    };
  }, [session?.user?.id]);

  async function signInWithEmail(email: string, password: string): Promise<string | null> {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error ? error.message : null;
  }

  async function signUpWithEmail(email: string, password: string): Promise<AuthResult> {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin }
    });
    return {
      error: error ? error.message : null,
      requiresConfirmation: !data.session,
    };
  }

  async function resendConfirmationEmail(email: string): Promise<string | null> {
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: window.location.origin }
    });
    return error ? error.message : null;
  }

  async function signInWithGoogle(): Promise<void> {
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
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
