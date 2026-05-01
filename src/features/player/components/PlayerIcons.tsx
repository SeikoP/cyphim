import type { ReactNode } from "react";

type IconProps = {
  className?: string;
};

function PlayerSvg({ className, children, viewBox = "0 0 24 24" }: IconProps & { children: ReactNode; viewBox?: string }) {
  return (
    <svg className={className} viewBox={viewBox} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export function IconPlay({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 6.4v11.2c0 .8.86 1.3 1.56.9l8.2-5.6a1.08 1.08 0 0 0 0-1.8l-8.2-5.6A1.08 1.08 0 0 0 8 6.4Z" />
    </svg>
  );
}

export function IconPause({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 5.8A1.2 1.2 0 0 1 8.2 4.6h1.6A1.2 1.2 0 0 1 11 5.8v12.4a1.2 1.2 0 0 1-1.2 1.2H8.2A1.2 1.2 0 0 1 7 18.2Z" />
      <path d="M13 5.8a1.2 1.2 0 0 1 1.2-1.2h1.6A1.2 1.2 0 0 1 17 5.8v12.4a1.2 1.2 0 0 1-1.2 1.2h-1.6a1.2 1.2 0 0 1-1.2-1.2Z" />
    </svg>
  );
}

export function IconSeekBack({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="M10 7 4 12l6 5" /><path d="M20 7l-6 5 6 5" /></PlayerSvg>;
}

export function IconSeekForward({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="m14 7 6 5-6 5" /><path d="m4 7 6 5-6 5" /></PlayerSvg>;
}

export function IconBack({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="m15 18-6-6 6-6" /></PlayerSvg>;
}

export function IconMore({ className }: IconProps) {
  return <PlayerSvg className={className}><circle cx="12" cy="5" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="12" cy="19" r="1.2" /></PlayerSvg>;
}

export function IconDownload({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="M12 3v10" /><path d="m7.5 9 4.5 4.5L16.5 9" /><path d="M5 17.5V20h14v-2.5" /></PlayerSvg>;
}

export function IconUnlock({ className }: IconProps) {
  return <PlayerSvg className={className}><rect x="5" y="11" width="14" height="9" rx="2.2" /><path d="M16 11V8.8a4 4 0 0 0-7.8-1.3" /></PlayerSvg>;
}

export function IconLock({ className }: IconProps) {
  return <PlayerSvg className={className}><rect x="5" y="11" width="14" height="9" rx="2.2" /><path d="M8 11V8.7a4 4 0 1 1 8 0V11" /></PlayerSvg>;
}

export function IconFullscreen({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="M8 4H4v4" /><path d="M16 4h4v4" /><path d="M20 16v4h-4" /><path d="M4 16v4h4" /></PlayerSvg>;
}

export function IconLightsOff({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="M9 18h6" /><path d="M10 21h4" /><path d="M8.5 14.5A5.5 5.5 0 1 1 17 10a5.2 5.2 0 0 1-1.6 3.7c-.9.9-1.4 1.6-1.4 2.3H10c0-.7-.5-1.5-1.4-2.3A5.08 5.08 0 0 1 7 10" /><path d="m4 4 16 16" /></PlayerSvg>;
}

export function IconSeekHud({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="m8 8-4 4 4 4" /><path d="M20 8l-4 4 4 4" /><path d="M9 12h6" /></PlayerSvg>;
}

export function IconVolume({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="M5 10h3l4-4v12l-4-4H5z" /><path d="M16 9a4 4 0 0 1 0 6" /></PlayerSvg>;
}

export function IconBrightness({ className }: IconProps) {
  return <PlayerSvg className={className}><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v2.1" /><path d="M12 19.1v2.1" /><path d="m5.6 5.6 1.5 1.5" /><path d="m16.9 16.9 1.5 1.5" /><path d="M2.8 12h2.1" /><path d="M19.1 12h2.1" /><path d="m5.6 18.4 1.5-1.5" /><path d="m16.9 7.1 1.5-1.5" /></PlayerSvg>;
}

export function IconRotate({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="M4 12a8 8 0 0 1 13.7-5.7L20 8.7V4" /><path d="M20 12a8 8 0 0 1-13.7 5.7L4 15.3V20" /></PlayerSvg>;
}

export function IconAspect({ className }: IconProps) {
  return <PlayerSvg className={className}><rect x="4" y="6" width="16" height="12" rx="2.2" /><path d="M8 9h8" /><path d="M8 15h5" /></PlayerSvg>;
}
