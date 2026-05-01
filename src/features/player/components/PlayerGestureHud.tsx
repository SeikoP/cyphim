import type { MobileGestureHud } from "../../../pages/player-runtime/types";
import { IconBrightness, IconSeekHud, IconVolume } from "./PlayerIcons";

interface PlayerGestureHudProps {
  gestureHud: MobileGestureHud;
  useUnifiedGestureHud: boolean;
}

export function PlayerGestureHud({ gestureHud, useUnifiedGestureHud }: PlayerGestureHudProps) {
  if (!gestureHud) return null;

  const hudSide = useUnifiedGestureHud ? "center" : (gestureHud.side || "center");

  return (
    <div
      className={`cp-player-gesture-hud cp-player-gesture-hud--${hudSide} ${gestureHud.placement === "top" ? "cp-player-gesture-hud--top" : ""} ${gestureHud.tone === "seek-compact" ? "cp-player-gesture-hud--seek-compact" : ""} ${useUnifiedGestureHud ? "cp-player-gesture-hud--stacked" : ""}`}
      aria-live="polite"
    >
      <span className={`cp-player-gesture-hud__icon cp-player-gesture-hud__icon--${gestureHud.type}`} aria-hidden="true">
        {gestureHud.type === "seek" ? <IconSeekHud className="cp-player-svg-icon cp-player-svg-icon--lg" /> : gestureHud.type === "volume" ? <IconVolume className="cp-player-svg-icon cp-player-svg-icon--lg" /> : <IconBrightness className="cp-player-svg-icon cp-player-svg-icon--lg" />}
      </span>
      <span className="cp-player-gesture-hud__label">{gestureHud.label}</span>
      <span className="cp-player-gesture-hud__detail">{gestureHud.detail}</span>
    </div>
  );
}
