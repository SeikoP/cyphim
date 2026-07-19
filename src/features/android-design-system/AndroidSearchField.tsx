import type { InputHTMLAttributes } from "react";

type AndroidSearchFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

export function AndroidSearchField({ className, ...inputProps }: AndroidSearchFieldProps) {
  return (
    <input
      {...inputProps}
      type="search"
      className={["cp-input", "cp-android-search-field", className].filter(Boolean).join(" ")}
    />
  );
}
