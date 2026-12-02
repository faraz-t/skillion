"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { accuracyFromError, makeRng } from "@/lib/skillion";
import { boardPoint, GameBoard } from "./game-board";
import { GameResult } from "./game-result";
import type { GameProps, Outcome } from "./types";

const CLOCK_CENTERS = [
  { x: 90, y: 125 },
  { x: 270, y: 125 },
  { x: 90, y: 280 },
  { x: 270, y: 280 },
];
const CLOCK_RADIUS = 50;
const FADE_START = 2;
const FADE_DURATION = 0.6;

export default function StopwatchGame({ difficulty, seed, maxPoints, onComplete }: GameProps) {
  const targets = useMemo(() => {
    const rng = makeRng(`${seed}:timer:${difficulty}`);
    const times = Array.from({ length: 101 }, (_, index) => 5 + index / 10);
    for (let index = 0; index < 4; index += 1) {
      const swapIndex = index + Math.floor(rng() * (times.length - index));
      [times[index], times[swapIndex]] = [times[swapIndex], times[index]];
    }
    return times.slice(0, 4);
  }, [seed, difficulty]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [clockNow, setClockNow] = useState(0);
  const [stoppedAt, setStoppedAt] = useState<Array<number | null>>([null, null, null, null]);
  const frame = useRef<number | null>(null);
  const [result, setResult] = useState<Outcome | null>(null);

  useEffect(() => {
    if (startedAt === null || result) return;
    const tick = () => {
      setClockNow(performance.now());
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [startedAt, result]);

  const start = () => {
    if (startedAt !== null) return;
    const now = performance.now();
    setStartedAt(now);
    setClockNow(now);
  };

  const stopClock = (index: number) => {
    if (startedAt === null || stoppedAt[index] !== null || result) return;
    const elapsed = (performance.now() - startedAt) / 1000;
    const next = [...stoppedAt];
    next[index] = elapsed;
    setStoppedAt(next);

    if (next.every((time): time is number => time !== null)) {
      const accuracies = next.map((time, clockIndex) =>
        accuracyFromError(
          Math.abs(time - targets[clockIndex]),
          0.405 + 0.0405 * targets[clockIndex],
        ),
      );
      const accuracy = accuracies.reduce((sum, value) => sum + value, 0) / accuracies.length;
      const details = next.map(
        (time, clockIndex) => `#${clockIndex + 1}: ${time.toFixed(2)}s (target ${targets[clockIndex].toFixed(1)}s)`,
      );
      setResult({
        accuracy,
        detail: `${details.join(" · ")}.`,
      });
    }
  };

  const handleBoardPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (startedAt === null || result) return;
    const point = boardPoint(event.currentTarget, event);
    if (point.x < 24 || point.x > 336 || point.y < 60 || point.y > 355) return;
    const column = point.x < 180 ? 0 : 1;
    const row = point.y < 205 ? 0 : 1;
    stopClock(row * 2 + column);
  };

  const board = (
    <GameBoard label="Stopwatch" onPointerDown={startedAt !== null && !result ? handleBoardPointerDown : undefined}>
      {CLOCK_CENTERS.map((center, index) => {
        const stopped = stoppedAt[index];
        const elapsed = stopped ?? Math.max(0, (clockNow - (startedAt ?? clockNow)) / 1000);
        const opacity = stopped !== null || elapsed <= FADE_START
          ? 1
          : Math.max(0, 1 - (elapsed - FADE_START) / FADE_DURATION);
        return (
          <g key={index}>
            <circle cx={center.x} cy={center.y} r={CLOCK_RADIUS} className="board-guide" />
            <text
              x={center.x}
              y={center.y + 8}
              textAnchor="middle"
              className="timer-clock-value"
              style={{ opacity }}
            >
              {elapsed.toFixed(2)}
            </text>
            {(startedAt === null || stopped !== null) && (
              <text
                x={center.x}
                y={center.y + CLOCK_RADIUS + 18}
                textAnchor="middle"
                className="board-label"
                fontSize="12"
              >
                {stopped !== null ? "Stopped" : `Target ${targets[index].toFixed(1)}s`}
              </text>
            )}
          </g>
        );
      })}
      <line x1="180" y1="60" x2="180" y2="355" className="board-dashed" />
      <line x1="24" y1="205" x2="336" y2="205" className="board-dashed" />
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

  const stoppedCount = stoppedAt.filter((time) => time !== null).length;
  return (
    <div className="game-content">
      <p className="game-prompt">
        {startedAt === null
          ? <>Stop all four clocks at their targets: {targets.map((time) => `${time.toFixed(1)}s`).join(", ")}.</>
          : <>Tap each clock to stop it. {stoppedCount} / 4 stopped.</>}
      </p>
      {board}
      {startedAt === null && (
        <button type="button" className="primary-button" onClick={start}>
          Start
        </button>
      )}
    </div>
  );
}
