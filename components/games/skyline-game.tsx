"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { accuracyFromError, makeRng } from "@/lib/skillion";
import { boardPoint, clamp, Countdown, GameBoard } from "./game-board";
import { GameResult } from "./game-result";
import type { GameProps, Outcome } from "./types";

// The field is the full 360×360 board, like the other memory games. Bars sit inside it,
// with a HUD row above them and number labels underneath.
const FIELD = 360;
const LEFT = 24;
const RIGHT = 336;
const TOP = 56;
const BASELINE = 322;
const BAR_HEIGHT = BASELINE - TOP;
const GRID = [0.25, 0.5, 0.75, 1];

type Phase = "ready" | "showing" | "rebuilding";

/** Same outcome colours the grid uses for row locks, keyed on how far a bar was off. */
function errorTone(error: number) {
  if (error <= 0.03) return "good";
  if (error <= 0.08) return "lime";
  if (error <= 0.15) return "warn";
  return "bad";
}

export default function SkylineGame({ difficulty, seed, maxPoints, onComplete }: GameProps) {
  const layout = useMemo(() => {
    const rng = makeRng(`${seed}:skyline:${difficulty}`);
    const count = 5 + difficulty;
    return {
      heights: Array.from({ length: count }, () => 0.18 + rng() * 0.76),
      showFor: Math.max(2.5, 5 - difficulty * 0.45),
    };
  }, [seed, difficulty]);
  const [phase, setPhase] = useState<Phase>("ready");
  const [heights, setHeights] = useState<number[]>([]);
  const [touched, setTouched] = useState<boolean[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [result, setResult] = useState<Outcome | null>(null);
  const timer = useRef<number | null>(null);
  const draggingBar = useRef<number | null>(null);
  const count = layout.heights.length;
  const slotWidth = (RIGHT - LEFT) / count;
  const barWidth = slotWidth * 0.7;

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  const start = () => {
    if (phase !== "ready") return;
    setPhase("showing");
    timer.current = window.setTimeout(() => {
      setHeights(new Array(count).fill(0.5));
      setTouched(new Array(count).fill(false));
      setPhase("rebuilding");
      timer.current = null;
    }, layout.showFor * 1000);
  };

  const setBar = (event: React.PointerEvent<SVGSVGElement>, index: number) => {
    const point = boardPoint(event.currentTarget, event);
    const height = clamp((BASELINE - point.y) / BAR_HEIGHT, 0, 1);
    setHeights((current) => current.map((value, barIndex) => (barIndex === index ? height : value)));
    setTouched((current) => current.map((value, barIndex) => value || barIndex === index));
    setSelected(index);
  };

  const pickBar = (event: React.PointerEvent<SVGSVGElement>) => {
    const point = boardPoint(event.currentTarget, event);
    if (point.x < LEFT || point.x > RIGHT || point.y < 0 || point.y > FIELD) return;
    const index = Math.min(count - 1, Math.floor((point.x - LEFT) / slotWidth));
    draggingBar.current = index;
    setBar(event, index);
  };

  const rebuilding = phase === "rebuilding" && !result;
  const errors = layout.heights.map((height, index) => Math.abs(height - (heights[index] ?? 0)));
  const averageError = errors.length ? errors.reduce((sum, value) => sum + value, 0) / errors.length : 0;
  const readout = selected !== null ? Math.round((heights[selected] ?? 0) * 100) : null;

  const board = (
    <GameBoard
      label="Skyline"
      onPointerDown={rebuilding ? (event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        pickBar(event);
      } : undefined}
      onPointerMove={rebuilding ? (event) => {
        if (event.buttons && draggingBar.current !== null) setBar(event, draggingBar.current);
      } : undefined}
      onPointerUp={() => { draggingBar.current = null; }}
    >
      <rect x="0" y="0" width={FIELD} height={FIELD} className="skyline-field" />
      {GRID.map((fraction) => (
        <line
          key={fraction}
          x1={LEFT}
          x2={RIGHT}
          y1={BASELINE - fraction * BAR_HEIGHT}
          y2={BASELINE - fraction * BAR_HEIGHT}
          className="skyline-grid"
        />
      ))}
      <line x1={LEFT} y1={BASELINE} x2={RIGHT} y2={BASELINE} className="skyline-ground" />

      {phase !== "showing" && (
        <text x={LEFT} y="30" className="board-hud">
          {result
            ? "Error"
            : phase === "ready"
              ? `${count} bars`
              : selected !== null ? `Bar ${selected + 1}` : "Drag a bar"}
        </text>
      )}
      <text x={RIGHT} y="30" textAnchor="end" className="board-hud">
        {result ? `${(averageError * 100).toFixed(1)}%` : rebuilding && readout !== null ? `${readout}%` : ""}
      </text>

      {layout.heights.map((height, index) => {
        const x = LEFT + index * slotWidth + (slotWidth - barWidth) / 2;
        const shown = phase === "showing" ? height : heights[index] ?? 0;
        const drawn = phase === "showing" || phase === "rebuilding" || Boolean(result);
        const className = [
          "skyline-bar",
          phase === "showing" ? "showing" : "",
          rebuilding && !touched[index] ? "untouched" : "",
          rebuilding && selected === index ? "active" : "",
          result ? `tone-${errorTone(errors[index])}` : "",
        ].filter(Boolean).join(" ");
        return (
          <g key={index}>
            {drawn && (
              <rect x={x} y={BASELINE - shown * BAR_HEIGHT} width={barWidth} height={shown * BAR_HEIGHT} className={className} />
            )}
            {result && (
              <rect
                x={x}
                y={BASELINE - height * BAR_HEIGHT}
                width={barWidth}
                height={height * BAR_HEIGHT}
                className="skyline-answer"
              />
            )}
            {phase !== "ready" && (
              <text x={x + barWidth / 2} y={BASELINE + 22} textAnchor="middle" className="skyline-label">
                {index + 1}
              </text>
            )}
          </g>
        );
      })}

    </GameBoard>
  );

  if (result) {
    return (
      <GameResult
        accuracy={result.accuracy}
        maxPoints={maxPoints}
        detail={result.detail}
        board={board}
        onDone={() => onComplete(result.accuracy, result.detail)}
      />
    );
  }

  const prompt = phase === "ready"
    ? "Memorize the skyline, then rebuild each bar by dragging it to the remembered height."
    : phase === "showing"
      ? "Memorize the bar heights…"
      : "Drag each bar up or down to match the skyline.";

  return (
    <div className="game-content">
      <p className="game-prompt">{prompt}</p>
      {phase === "showing" ? <Countdown seconds={layout.showFor} /> : <div className="countdown idle" aria-hidden="true" />}
      {board}
      <button
        type="button"
        className="primary-button"
        data-start={phase === "ready" ? "" : undefined}
        disabled={phase === "showing"}
        onClick={() => {
          if (phase === "ready") {
            start();
          } else if (phase === "rebuilding") {
            setResult({
              accuracy: accuracyFromError(averageError, 0.1),
              detail: `Average bar-height error: ${(averageError * 100).toFixed(1)}%.`,
            });
          }
        }}
      >
        {phase === "ready" ? "Show skyline" : phase === "showing" ? "Memorize…" : "Lock in"}
      </button>
    </div>
  );
}
