import type { ButtonHTMLAttributes } from "react";
import { Link, type LinkProps } from "react-router-dom";

export type AndroidActionVariant = "primary" | "secondary" | "ghost" | "danger";

interface AndroidPillButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: AndroidActionVariant;
  loading?: boolean;
  loadingLabel?: string;
}

interface AndroidPillLinkProps extends LinkProps {
  variant?: AndroidActionVariant;
}

function actionClassName(variant: AndroidActionVariant, className?: string): string {
  return ["cp-android-pill", `cp-android-pill--${variant}`, className].filter(Boolean).join(" ");
}

export function AndroidPillButton({
  variant = "ghost",
  loading = false,
  loadingLabel = "Đang xử lý",
  disabled,
  className,
  children,
  ...buttonProps
}: AndroidPillButtonProps) {
  return (
    <button
      {...buttonProps}
      className={actionClassName(variant, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-label={loading ? loadingLabel : buttonProps["aria-label"]}
    >
      <span className="cp-android-control-label">{loading ? loadingLabel : children}</span>
    </button>
  );
}

export function AndroidPillLink({
  variant = "ghost",
  className,
  children,
  ...linkProps
}: AndroidPillLinkProps) {
  return (
    <Link {...linkProps} className={actionClassName(variant, className)}>
      <span className="cp-android-control-label">{children}</span>
    </Link>
  );
}
