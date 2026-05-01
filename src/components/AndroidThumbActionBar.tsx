import type { ReactNode } from "react";

interface AndroidThumbActionBarProps {
  children: ReactNode;
  labelledBy?: string;
}

export function AndroidThumbActionBar({ children, labelledBy }: AndroidThumbActionBarProps) {
  return (
    <div className="cp-android-thumb-action-bar" role="group" aria-labelledby={labelledBy}>
      {children}
    </div>
  );
}
