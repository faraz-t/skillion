"use client";

import type { CSSProperties } from "react";
import { Play } from "lucide-react";
import { formatPoints, type GameType } from "@/lib/skillion";
import { GAME_INFO } from "./game-info";

export function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

// Same colours as the row locks on the main grid, green (easy) to deep red (hard).
const ROW_COLORS = ["#77a75b", "#9aa75c", "#c0a45c", "#b87550", "#96483f", "#5f2021"];

/**
 * Pre-game screen: the name set large on the rainbow gradient, then the rules, what the game
 * is worth and where it sits on the difficulty ramp, and a full-width Play bar.
 */
export function GameIntro({
  type,
  name,
  maxPoints,
  row = 0,
  onStart,
  onClose,
}: {
  type: GameType;
  name: string;
  maxPoints: number;
  /** 1–25 for a grid tile; null for the finale. */
  gridPosition: number | null;
  /** Grid row the game sits in (0–4, 5 = finale). */
  row?: number;
  onStart: () => void;
  onClose: () => void;
}) {
  const info = GAME_INFO[type];
  // Shrink long names so the title always fits on one line.
  const titleSize = Math.min(15, 86 / (name.length * 0.62));
  return (
    <div
      className="stage-intro"
      style={{ "--title-size": `${titleSize}cqw` } as CSSProperties}
    >
      <div className="stage-hero">
        <button type="button" className="stage-close intro" onClick={onClose} aria-label="Close">
          <CloseIcon />
        </button>
        <h2 id="game-title" className="stage-title">{name}</h2>
      </div>

      <div className={`stage-body${type === "luck" ? " stage-body-finale" : ""}`}>
        <p className="stage-copy">{info.how}</p>

        {type !== "luck" && (
          <div className="stage-facts">
            <span>
              Up to <strong>{formatPoints(maxPoints)}</strong> points
            </span>
            {row < 5 && (
              <span className="stage-pips" aria-label={`Row ${row + 1} of 5`}>
                <span className="pips" aria-hidden="true">
                  {ROW_COLORS.slice(0, 5).map((c, i) => (
                    <b key={c} className={i <= row ? "on" : ""} style={{ "--pip": c } as CSSProperties} />
                  ))}
                </span>
                Row {row + 1} of 5
              </span>
            )}
          </div>
        )}

        <button type="button" className="stage-start" onClick={onStart} aria-label={`Start ${name}`} autoFocus>
          <span>Play</span>
          <span className="stage-start-arrow" aria-hidden="true"><Play size={15} fill="currentColor" /></span>
        </button>
      </div>
    </div>
  );
}
