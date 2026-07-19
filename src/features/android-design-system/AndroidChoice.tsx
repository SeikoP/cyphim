import type { ButtonHTMLAttributes, HTMLAttributes } from "react";

interface AndroidChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-pressed"> {
  pressed?: boolean;
}

interface AndroidBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: "neutral" | "success" | "warning" | "danger";
}

export function AndroidChip({ pressed = false, className, children, ...buttonProps }: AndroidChipProps) {
  return (
    <button
      {...buttonProps}
      type={buttonProps.type ?? "button"}
      aria-pressed={pressed}
      className={["cp-android-chip", className].filter(Boolean).join(" ")}
    >
      <span className="cp-android-control-label">{children}</span>
    </button>
  );
}

export function AndroidBadge({ tone = "neutral", className, children, ...badgeProps }: AndroidBadgeProps) {
  return (
    <span
      {...badgeProps}
      className={["cp-android-badge", `cp-android-badge--${tone}`, className].filter(Boolean).join(" ")}
    >
      {children}
    </span>
  );
}
