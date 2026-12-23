import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

type Mode = "login" | "register";

function normalizeAuthError(error: string | null | undefined): string {
  if (!error) return "Đã xảy ra lỗi không xác định.";
  const lower = error.toLowerCase();
  if (lower.includes("email not confirmed")) return "Email chưa xác thực. Vui lòng kiểm tra hộp thư hoặc gửi lại email xác thực.";
  if (lower.includes("invalid login credentials")) return "Email hoặc mật khẩu không đúng.";
  if (lower.includes("user already registered")) return "Email này đã được đăng ký.";
  if (lower.includes("provider is not enabled")) return "Đăng nhập Google chưa được bật trong Supabase.";
  if (lower.includes("popup") || lower.includes("oauth")) return "Không thể mở đăng nhập Google. Vui lòng thử lại hoặc dùng email/mật khẩu.";
  if (lower.includes("failed to fetch") || lower.includes("network")) return "Không kết nối được Supabase. Kiểm tra mạng hoặc cấu hình VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY.";
  return error;
}

export function AuthPage() {
  const { signInWithEmail, signUpWithEmail, resendConfirmationEmail, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get("returnTo");
  const postAuthPath = returnTo && returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/";
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showResendConfirm, setShowResendConfirm] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setShowResendConfirm(false);
    setLoading(true);

    try {
      if (mode === "login") {
        const err = await signInWithEmail(email, password);
        if (err) {
          setError(normalizeAuthError(err));
          if (String(err).toLowerCase().includes("email not confirmed")) {
            setShowResendConfirm(true);
          }
          return;
        }
        navigate(postAuthPath);
        return;
      }

      const result = await signUpWithEmail(email, password);
      if (result.error) {
        setError(normalizeAuthError(result.error));
        return;
      }
      if (result.requiresConfirmation) {
        setInfo("Đăng ký thành công! Kiểm tra email để xác nhận tài khoản.");
        setShowResendConfirm(true);
        return;
      }
      setInfo("Đăng ký thành công. Bạn đã được đăng nhập ngay.");
      navigate(postAuthPath);
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : "Không thể xử lý đăng nhập lúc này.";
      setError(normalizeAuthError(message));
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    setInfo(null);
    setShowResendConfirm(false);
    setLoading(true);
    const err = await signInWithGoogle(`${window.location.origin}${window.location.pathname}#${postAuthPath}`);
    if (err) {
      setError(normalizeAuthError(err));
      setLoading(false);
      return;
    }
    setInfo("Đang chuyển sang Google để xác thực...");
    setLoading(false);
  }

  async function handleResendConfirmation() {
    if (!email.trim()) {
      setError("Vui lòng nhập email để gửi lại xác thực.");
      return;
    }

    setLoading(true);
    setError(null);
    const err = await resendConfirmationEmail(email.trim());
    if (err) {
      setError(normalizeAuthError(err));
    } else {
      setInfo("Đã gửi lại email xác thực. Vui lòng kiểm tra hộp thư đến và spam.");
    }
    setLoading(false);
  }

  return (
    <div className="flex min-h-[80vh] items-center justify-center px-4">
      <div className="cp-panel cp-reveal w-full max-w-sm p-8">
        <h1 className="mb-6 text-center text-2xl font-bold text-white">
          {mode === "login" ? "Đăng nhập" : "Đăng ký"}
        </h1>

        {/* Google Sign-in */}
        <button
          type="button"
          aria-label="Đăng nhập bằng tài khoản Google"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="cp-btn cp-btn-ghost mb-4 flex w-full items-center justify-center gap-2"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          Tiếp tục với Google
        </button>

        <div className="mb-4 flex items-center gap-2 text-xs text-slate-500">
          <div className="h-px flex-1 bg-white/10" />
          hoặc
          <div className="h-px flex-1 bg-white/10" />
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input
            type="email"
            required
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="cp-input"
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="Mật khẩu (ít nhất 6 ký tự)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="cp-input"
          />

          {error && <p className="cp-error text-xs">{error}</p>}
          {info && <p className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">{info}</p>}
          {showResendConfirm && (
            <button
              type="button"
              onClick={handleResendConfirmation}
              disabled={loading}
              className="cp-btn cp-btn-ghost"
            >
              Gửi lại email xác thực
            </button>
          )}

          <button
            type="submit"
            disabled={loading}
            className="cp-btn cp-btn-primary mt-1"
          >
            {loading ? "Đang xử lý..." : mode === "login" ? "Đăng nhập" : "Đăng ký"}
          </button>
        </form>

        <p className="mt-4 text-center text-sm text-slate-400">
          {mode === "login" ? "Chưa có tài khoản?" : "Đã có tài khoản?"}{" "}
          <button
            type="button"
            onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(null); setInfo(null); }}
            className="font-medium text-cinema-accent hover:underline"
          >
            {mode === "login" ? "Đăng ký ngay" : "Đăng nhập"}
          </button>
        </p>
      </div>
    </div>
  );
}
