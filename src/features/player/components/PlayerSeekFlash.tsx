import type { SeekFlash } from "../../../pages/player-runtime/types";
import { IconSeekBack, IconSeekForward } from "./PlayerIcons";

interface PlayerSeekFlashProps {
  seekFlash: SeekFlash;
}

export function PlayerSeekFlash({ seekFlash }: PlayerSeekFlashProps) {
  if (!seekFlash) return null;

  return (
    <div key={seekFlash.key} className={`cp-player-seek-flash cp-player-seek-flash--${seekFlash.side}`} aria-hidden="true">
      <span className="cp-player-seek-flash__icon">{seekFlash.side === "left" ? <IconSeekBack className="cp-player-svg-icon cp-player-svg-icon--lg" /> : <IconSeekForward className="cp-player-svg-icon cp-player-svg-icon--lg" />}</span>
      <span className="cp-player-seek-flash__value">{seekFlash.label}</span>
    </div>
  );
}
