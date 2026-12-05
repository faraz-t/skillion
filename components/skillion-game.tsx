"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  GAME_POOL,
  UNLOCK_THRESHOLDS,
  buildDailyGames,
  formatPoints,
  getDailyNumber,
  getDailySeed,
  ROW_VALUES,
  STORAGE_PREFIX,
  type CellResult,
  type GameDefinition,
} from "@/lib/skillion";
import { GAME_COMPONENTS, type AnyGameType } from "./games/game-registry";
import { GameIntro } from "./games/game-intro";
import { PracticeContext } from "./games/game-result";
import { Info, ScrollText, Unlock } from "lucide-react";
import { InfoSheet, type SheetKind } from "./info-sheet";
import { IntroTour } from "./intro-tour";

type UnlockPhase = "idle" | "waiting" | "flash" | "fall" | "gone";
type RowUnlockAnimation = { phase: UnlockPhase; fallX: number };

const initialRowUnlockAnimations = (): RowUnlockAnimation[] =>
  Array.from({ length: 5 }, () => ({ phase: "idle", fallX: 0 }));

function shortPoints(value: number) {
  return value >= 1000 ? `${+(value / 1000).toFixed(1)}k` : String(value);
}

function scoreTone(accuracy: number): "green" | "yellow" | "red" {
  if (accuracy >= 0.8) return "green";
  if (accuracy >= 0.45) return "yellow";
  return "red";
}

function scoreEmoji(accuracy: number) {
  const emojis = { green: "🟩", yellow: "🟨", red: "🟥" };
  return emojis[scoreTone(accuracy)];
}

function rowOf(index: number) {
  return Math.floor(index / 5);
}

function maxOf(index: number) {
  return ROW_VALUES[rowOf(index)];
}

function difficultyOf(index: number) {
  return rowOf(index);
}

function isCellResult(value: unknown): value is CellResult | null {
  if (value === null) return true;
  if (typeof value !== "object") return false;
  const cell = value as Record<string, unknown>;
  return typeof cell.points === "number" && typeof cell.accuracy === "number";
}

export default function SkillionGame() {
  // The local date key (YYYY-MM-DD) is the one seed for the player's day: the game order and
  // every puzzle inside each game are derived from it.
  const [seed, setSeed] = useState("");
  const runSeed = seed;
  const dailyNumber = seed ? getDailyNumber(seed) : 0;
  const storageKey = `${STORAGE_PREFIX}${seed}`;
  const practiceKey = `${STORAGE_PREFIX}${seed}:practice`;
  const games = useMemo(
    () => (runSeed ? buildDailyGames(runSeed) : []),
    [runSeed],
  );
  const [cells, setCells] = useState<Array<CellResult | null>>(() => new Array(25).fill(null));
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  // false = pre-game intro screen, true = the game itself is running.
  const [playing, setPlaying] = useState(false);
  const [practiceMode, setPracticeMode] = useState(false);
  const [practiced, setPracticed] = useState<boolean[]>(() => new Array(25).fill(false));
  const [practiceNotice, setPracticeNotice] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [tourReplayKey, setTourReplayKey] = useState(0);
  const unlockTimers = useRef<number[]>([]);
  const [rowUnlockAnimations, setRowUnlockAnimations] = useState(initialRowUnlockAnimations);

  useEffect(() => () => {
    unlockTimers.current.forEach(window.clearTimeout);
  }, []);

  // Escape closes the intro (never a running game, so a game can't be restarted for another
  // attempt); the page behind the stage doesn't scroll while it's open.
  useEffect(() => {
    if (activeIndex === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !playing) {
        setActiveIndex(null);
      }
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [activeIndex, playing]);

  // Starting from the intro screen also presses the game's own "start" button (Show the dots,
  // Spin, Launch…), so the player doesn't have to press start twice.
  useEffect(() => {
    if (!playing) return;
    const frame = requestAnimationFrame(() => {
      stageRef.current?.querySelector<HTMLButtonElement>("[data-start]")?.click();
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, activeIndex]);

  const openGame = (index: number) => {
    setPlaying(false);
    setActiveIndex(index);
  };

  // Pick today's local date on mount, and again if the page is left open past local midnight.
  // The switch waits until no game is open, so a run in progress is never pulled out from under
  // the player.
  const busyRef = useRef(false);
  busyRef.current = activeIndex !== null;
  const seedRef = useRef("");
  useEffect(() => {
    const sync = () => {
      const today = getDailySeed();
      const current = seedRef.current;
      if (current === today) return;
      if (current && busyRef.current) return;
      if (current) {
        // New day: clear the old day's board straight away; the new day's saved progress (if
        // any) is loaded by the effect below once the new seed is in place.
        unlockTimers.current.forEach(window.clearTimeout);
        unlockTimers.current = [];
        setRowUnlockAnimations(initialRowUnlockAnimations());
        setCells(new Array<CellResult | null>(25).fill(null));
        setPracticeMode(false);
        setPracticed(new Array(25).fill(false));
      }
      seedRef.current = today;
      setSeed(today);
    };
    const first = window.setTimeout(sync, 0);
    const interval = window.setInterval(sync, 10000);
    const onVisible = () => { if (!document.hidden) sync(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", sync);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", sync);
    };
  }, []);

  useEffect(() => {
    if (!seed) return;
    const timeout = window.setTimeout(() => {
      try {
        const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "null");
        if (
          Array.isArray(saved) &&
          (saved.length === 25 || saved.length === 26) &&
          saved.every(isCellResult)
        ) {
          setCells(saved.slice(0, 25));
        }
        const savedPractice: unknown = JSON.parse(localStorage.getItem(practiceKey) ?? "null");
        if (Array.isArray(savedPractice) && savedPractice.length === 25) {
          setPracticeMode(true);
          setPracticed(savedPractice.map(Boolean));
        } else {
          setPracticeMode(false);
          setPracticed(new Array(25).fill(false));
        }
      } catch {
        // Progress remains in memory if browser storage is unavailable.
      }
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [seed, storageKey, practiceKey]);

  const skillPoints = cells.reduce((sum, cell) => sum + (cell?.points ?? 0), 0);
  const total = skillPoints;
  const isUnlocked = (row: number) => skillPoints >= UNLOCK_THRESHOLDS[row];
  const isOpen = (index: number) =>
    !cells[index] && !practiced[index] && (isUnlocked(rowOf(index)) || practiceMode);
  const hasPlayableGame = cells.some(
    (cell, index) => !cell && isUnlocked(rowOf(index)),
  );
  // The left gutter is a ruler: row r's band fills as skill points travel from its threshold
  // to the next one, so the line arrives at each lock just as the row opens.
  const skillMax = ROW_VALUES.reduce((sum, value) => sum + value, 0) * 5;
  const gaugeFill = (row: number) => {
    const from = UNLOCK_THRESHOLDS[row];
    const to = row < UNLOCK_THRESHOLDS.length - 1 ? UNLOCK_THRESHOLDS[row + 1] : skillMax;
    return Math.max(0, Math.min(1, (skillPoints - from) / (to - from)));
  };
  const shareAvailable = !hasPlayableGame;

  const saveResult = (index: number, accuracy: number) => {
    const points = Math.round((maxOf(index) * accuracy) / 10) * 10;
    const next = [...cells];
    next[index] = { points, accuracy };
    const nextSkillPoints = next.reduce((sum, cell) => sum + (cell?.points ?? 0), 0);
    UNLOCK_THRESHOLDS.forEach((threshold, row) => {
      if (skillPoints >= threshold || nextSkillPoints < threshold) return;
      const fallX = Math.round((Math.random() < 0.5 ? -1 : 1) * (60 + Math.random() * 50));
      setRowUnlockAnimations((current) =>
        current.map((animation, currentRow) =>
          currentRow === row ? { phase: "waiting", fallX } : animation,
        ),
      );
      unlockTimers.current.push(window.setTimeout(() => {
        setRowUnlockAnimations((current) =>
          current.map((animation, currentRow) =>
            currentRow === row ? { ...animation, phase: "flash" } : animation,
          ),
        );
        unlockTimers.current.push(window.setTimeout(() => {
          setRowUnlockAnimations((current) =>
            current.map((animation, currentRow) =>
              currentRow === row ? { ...animation, phase: "fall" } : animation,
            ),
          );
          unlockTimers.current.push(window.setTimeout(() => {
            setRowUnlockAnimations((current) =>
              current.map((animation, currentRow) =>
                currentRow === row ? { ...animation, phase: "gone" } : animation,
              ),
            );
          }, 1150));
        }, 420));
      }, 1300));
    });
    setCells(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Scoring should continue even if storage is unavailable.
    }
    setActiveIndex(null);
  };

  const savePractice = (index: number) => {
    const next = [...practiced];
    next[index] = true;
    setPracticed(next);
    try {
      localStorage.setItem(practiceKey, JSON.stringify(next));
    } catch {
      // Practice progress stays in memory if browser storage is unavailable.
    }
    setActiveIndex(null);
  };

  const startPractice = () => {
    setPracticeNotice(false);
    setPracticeMode(true);
    try {
      localStorage.setItem(practiceKey, JSON.stringify(practiced));
    } catch {
      // Practice mode just won't survive a reload.
    }
  };
  const canPractice = shareAvailable && !practiceMode && cells.some((cell) => !cell);

  // Luck remains implemented and registered, but is temporarily omitted from the daily run.
  const activeGame: GameDefinition | null = activeIndex === null ? null : games[activeIndex];

  const shareText = [
    `SKILLION #${dailyNumber}`,
    seed,
    ...Array.from({ length: 5 }, (_, row) =>
      Array.from({ length: 5 }, (_, column) => {
        const cell = cells[row * 5 + column];
        if (!cell) return "⬛";
        return scoreEmoji(cell.accuracy);
      }).join(""),
    ),
    `${formatPoints(total)} / 1,000,000`,
    "https://skillion.cc",
  ].join("\n");

  const ActiveGameComponent = activeGame ? GAME_COMPONENTS[activeGame.type as AnyGameType] : null;

  return (
    <main className="game-wrap">
      <header className="game-header">
        <div className="brand-line">
          <span className="brand-mark" aria-hidden="true">✶</span>
          <h1>SKILLION</h1>
          <span className="brand-mark" aria-hidden="true">✶</span>
        </div>
        <div className="game-meta">
          <span>{seed ? `DAILY #${dailyNumber} - ${seed}` : "\u00A0"}</span>
          <span><strong>{formatPoints(total)}</strong> / 1,000,000</span>
        </div>
      </header>

      {shareAvailable && (
        <section className="game-end" aria-live="polite">
          <pre className="share-result">{shareText}</pre>
          <div className="share-actions">
            <button
              type="button"
              className="primary-button"
              onClick={() => void navigator.clipboard?.writeText(shareText)}
            >
              Copy result
            </button>
            {canPractice && (
              <button
                type="button"
                className="primary-button share-practice"
                onClick={() => setPracticeNotice(true)}
              >
                Continue for practice
              </button>
            )}
          </div>
        </section>
      )}

      <section
        className="game-grid"
        aria-label="Daily game grid"
        style={{
          position: "relative",
          "--tour-game-left": "47px",
          "--tour-game-width": "calc(100% - 94px)",
        } as React.CSSProperties}
      >
        <div
          className="tour-games-target"
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: "0 auto 0 var(--tour-game-left)",
            zIndex: 1,
            width: "var(--tour-game-width)",
            pointerEvents: "none",
          }}
        />
        <div
          className="tour-locks-target"
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: "0 auto 0 0",
            zIndex: 1,
            width: "var(--tour-lock-column-width, 44px)",
            pointerEvents: "none",
          }}
        />
        {Array.from({ length: 5 }, (_, row) => {
          const animation = rowUnlockAnimations[row];
          const tokenClass = practiceMode || animation.phase === "gone" || (isUnlocked(row) && animation.phase === "idle")
            ? "row-lock-open"
            : "";
          return (
          <div className="game-row" key={row}>
            <div
              className={`row-lock row-lock-${row} ${tokenClass} row-lock-${animation.phase}`}
              style={{ "--fill": gaugeFill(row), "--fall-x": `${animation.fallX}px`, "--spin": animation.fallX < 0 ? -1 : 1 } as React.CSSProperties}
              title={isUnlocked(row) ? undefined : `Score ${formatPoints(UNLOCK_THRESHOLDS[row])} to unlock this row`}
            >
              <span className="row-lock-token">
                <span className="row-lock-token-y">
                  {animation.phase === "flash" || animation.phase === "fall"
                    ? <Unlock className="unlock-icon" aria-hidden="true" />
                    : <span className="lock-icon" aria-hidden="true" />}
                  <span className="lock-label">{shortPoints(UNLOCK_THRESHOLDS[row])}</span>
                </span>
              </span>
            </div>
            {Array.from({ length: 5 }, (_, column) => {
              const index = row * 5 + column;
              const game = games[index] ?? { type: GAME_POOL[0].type, name: "" };
              const open = isOpen(index);
              const result = cells[index];
              const isPracticed = !result && practiced[index];
              const displayName = practiceMode || result || isUnlocked(row)
                ? game.name
                : "???";
              const state = result ? "done" : isPracticed ? "done practiced" : open ? "open" : "locked";
              return (
                <button
                  type="button"
                  key={index}
                  className={`game-tile ${state}`}
                  style={{
                    "--image-x": `${column * 25}%`,
                    "--image-y": `${row * 25}%`,
                  } as React.CSSProperties}
                  disabled={!open}
                  onClick={() => openGame(index)}
                  title={`${displayName}: up to ${formatPoints(maxOf(index))} points`}
                >
                  <span className="tile-name">{displayName}</span>
                  <span className="tile-score">
                    {isPracticed ? (
                      "Practice"
                    ) : result ? (
                      <>
                        <span className={`tile-score-value score-${scoreTone(result.accuracy)}`}>
                          {shortPoints(result.points)}
                        </span>
                        <i>/{shortPoints(maxOf(index))}</i>
                      </>
                    ) : (
                      <span className="tile-score-value">{shortPoints(maxOf(index))}</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          );
        })}
      </section>

      <footer className="game-footer">
        <button
          type="button"
          className="footer-icon"
          onClick={() => setSheet("notes")}
          aria-label="Patch notes"
          title="Patch notes"
        >
          <ScrollText size={18} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="footer-icon"
          onClick={() => setSheet("info")}
          aria-label="Info"
          title="Info"
        >
          <Info size={18} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </footer>

      <IntroTour ready={Boolean(seed)} replayKey={tourReplayKey} />

      {sheet && (
        <InfoSheet
          kind={sheet}
          onClose={() => setSheet(null)}
          onViewTour={() => {
            setSheet(null);
            setTourReplayKey((key) => key + 1);
          }}
        />
      )}

      {activeIndex !== null && activeGame && ActiveGameComponent && (
        <div
          className="game-modal"
          role="dialog"
          aria-modal="true"
          aria-label={activeGame.name}
          onPointerDown={(event) => {
            // Tapping outside the card closes the intro, but not a game that has started.
            if (event.target === event.currentTarget && !playing) setActiveIndex(null);
          }}
        >
          <div className="stage" ref={stageRef}>
            {playing ? (
              <PracticeContext.Provider value={{ practice: practiceMode }}>
                <ActiveGameComponent
                  key={`${runSeed}:cell-${activeIndex}`}
                  difficulty={difficultyOf(activeIndex)}
                  seed={`${runSeed}:cell-${activeIndex}`}
                  maxPoints={maxOf(activeIndex)}
                  onComplete={(value) => {
                    if (practiceMode) savePractice(activeIndex);
                    else saveResult(activeIndex, value);
                  }}
                />
              </PracticeContext.Provider>
            ) : (
              <GameIntro
                type={activeGame.type}
                name={activeGame.name}
                maxPoints={maxOf(activeIndex)}
                gridPosition={activeIndex < 25 ? activeIndex + 1 : null}
                row={rowOf(activeIndex)}
                onStart={() => setPlaying(true)}
                onClose={() => setActiveIndex(null)}
              />
            )}
          </div>
        </div>
      )}
      {practiceNotice && (
        <div
          className="game-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Continue for practice"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setPracticeNotice(false);
          }}
        >
          <div className="practice-notice">
            <p>The remaining games have been unlocked, but you will not receive any points. Good luck!</p>
            <button type="button" className="primary-button" onClick={startPractice} autoFocus>
              PLAY
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
