// @vitest-environment jsdom

import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthPage } from "./AuthPage";

const authMocks = vi.hoisted(() => ({
  signInWithEmail: vi.fn(),
  signUpWithEmail: vi.fn(),
  resendConfirmationEmail: vi.fn(),
  signInWithGoogle: vi.fn(),
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: null,
    session: null,
    loading: false,
    signInWithEmail: authMocks.signInWithEmail,
    signUpWithEmail: authMocks.signUpWithEmail,
    resendConfirmationEmail: authMocks.resendConfirmationEmail,
    signInWithGoogle: authMocks.signInWithGoogle,
    signOut: vi.fn(),
  }),
}));

describe("AuthPage", () => {
  beforeEach(() => {
    authMocks.signInWithEmail.mockReset();
    authMocks.signInWithEmail.mockResolvedValue(null);
    authMocks.signUpWithEmail.mockReset();
    authMocks.signUpWithEmail.mockResolvedValue({ error: null, requiresConfirmation: false });
    authMocks.resendConfirmationEmail.mockReset();
    authMocks.resendConfirmationEmail.mockResolvedValue(null);
    authMocks.signInWithGoogle.mockReset();
    authMocks.signInWithGoogle.mockResolvedValue(null);
  });

  it("shows email/password auth failures on the form instead of throwing", async () => {
    authMocks.signInWithEmail.mockResolvedValue("Invalid login credentials");

    render(
      <MemoryRouter initialEntries={["/auth"]}>
        <AuthPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "user@example.com" } });
    fireEvent.change(screen.getByPlaceholderText("Mật khẩu (ít nhất 6 ký tự)"), { target: { value: "password1" } });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    expect(await screen.findByText("Email hoặc mật khẩu không đúng.")).toBeTruthy();
  });

  it("shows Google OAuth failures on the form instead of creating an unhandled rejection", async () => {
    authMocks.signInWithGoogle.mockResolvedValue("Provider is not enabled");

    render(
      <MemoryRouter initialEntries={["/auth"]}>
        <AuthPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập bằng tài khoản Google" }));

    await waitFor(() => {
      expect(authMocks.signInWithGoogle).toHaveBeenCalled();
    });
    expect(screen.getByText("Đăng nhập Google chưa được bật trong Supabase.")).toBeTruthy();
  });

  it("returns to the requested admin route after email login", async () => {
    render(
      <MemoryRouter initialEntries={["/auth?returnTo=%2Fadmin"]}>
        <Routes>
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/admin" element={<div>Admin route</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "admin@example.com" } });
    fireEvent.change(screen.getByPlaceholderText("Mật khẩu (ít nhất 6 ký tự)"), { target: { value: "password1" } });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    expect(await screen.findByText("Admin route")).toBeTruthy();
  });
});
