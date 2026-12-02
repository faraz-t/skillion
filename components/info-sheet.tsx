"use client";

import { useEffect } from "react";
import { CloseIcon } from "./games/game-intro";

export type SheetKind = "notes" | "info";

/** Popup for the two footer icons. */
export function InfoSheet({ kind, onClose }: { kind: SheetKind; onClose: () => void }) {
  // Escape closes; the page behind doesn't scroll while the popup is open.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const title = kind === "notes" ? "Patch notes" : "Info";

  return (
    <div
      className="game-modal"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet">
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close" autoFocus>
            <CloseIcon />
          </button>
        </div>
        <div className="sheet-body">{kind === "notes" ? <PatchNotes /> : <About />}</div>
      </div>
    </div>
  );
}

function PatchNotes() {
  return (
    <>
      <h3>
        Version 1.0 <time>Dec 2, 2026</time>
      </h3>
      <ul>
        <li>Skillion is no longer in testing mode!</li>
        <li>Began daily mode: today is Daily #1.</li>
      </ul>
      <h3>
        Version 0.3 <time>Dec 2, 2026</time>
      </h3>
      <ul>
        <li>New minigames added: <strong>Crash Landing, Seen Unseen.</strong></li>
        <li>Removed minigames: <strong>Ricochet, Prismatic.</strong></li>
        <li><strong>Orbit:</strong> Asteroids now gets faster and more frequent over time.</li>
        <li><strong>Waterfall:</strong> The water now flows at a constant speed relative to volume.</li>
        <li><strong>Convergence:</strong> Scoring system is now more difficult.</li>
        <li><strong>Lazer Tag:</strong> Added a pen tool for planning.</li>
        <li><strong>Stopwatch:</strong> Made timing less lenient.</li>
        <li>Added a fancy unlocking animation for each row.</li>
      </ul>
      <h3>
        Version 0.2 <time>Nov 30, 2026</time>
      </h3>
      <ul>
        <li>New minigames added: <strong>Skyline, Ricochet, Orbit, and Aperture.</strong></li>
        <li>Removed minigames: <strong>The Wheel, Number Line, Unscramble, and Crash Landing.</strong></li>
        <li><strong>Pizza:</strong> Now shows size of initial slice.</li>
        <li><strong>Tempo:</strong> Renamed to <strong>Heartbeat</strong> and redesigned.</li>
        <li><strong>Stopwatch:</strong> Reworked to be less boring (4x more stopwatches!).</li>
        <li><strong>Traveller:</strong> Made more difficult by optimizing the computer&apos;s path.</li>
        <li>Nerfed/buffed various games.</li>
        <li>Added space-bar control to various games.</li>
        <li>Changed final row unlock from 900k to 800k.</li>
        <li>Added a vertical score indicator beside the row locks.</li>
        <li>Added patch notes &amp; info to the main menu.</li>
      </ul>

      <h3>
        Version 0.1 <time>Nov 26, 2026</time>
      </h3>
      <ul>
        <li>Launched Skillion testing mode with 25 minigames and 1 finale minigame! (Original list: Count, Pizza, Split, Stopwatch, Gravity, Number Line, Minefield,
          The Wheel, Tempo, Unscramble, Sweet Spot, Perimeter, Color Match, Crash Landing, Lazer
          Tag, Traveller, Waterfall, Echolocation, Mirroring, Unfold, Reaction, Convergence,
          Hovercraft, Prismatic, and Pillar.)</li>
      </ul>
    </>
  );
}

function About() {
  return (
    <>
      <p>
        Skillion is a portmanteau of &quot;skill&quot; and &quot;million&quot;.
      </p>
      <p>
        It is a daily challenge with a grid of 25 minigames that test various skills such as
        reaction time, memory, and pattern recognition.
      </p>
      <p>
        The goal is to unlock each row by scoring
        enough points in the minigames, and ultimately unlock the final minigame.
      </p>
      <p>
        This game is designed to be challenging, and to encourage players to play every day and
        improve their skills over time. Don&apos;t be discouraged if you don&apos;t unlock the final
        minigame on your first try - keep practicing and you&apos;ll get there!
      </p>

      <h3>Credits</h3>
      <h4>Created by</h4>
      <ul>
        <li>ffz</li>
      </ul>
      <h4>Special thanks</h4>
      <ul>
        <li>cowislife - playtesting + minigame ideas + suggestions</li>
        <li>mazon lilo - playtesting + minigame ideas + suggestions</li>
        <li>kanku - playtesting</li>
      </ul>

      <h3>Feedback / Ideas</h3>
      <p>
        I will add a form here soon, so you can submit your feedback and ideas for new minigames, balancing updates, and other improvements. 
      </p>
    </>
  );
}
