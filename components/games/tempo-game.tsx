"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { accuracyFromError, makeRng } from "@/lib/skillion";
import { GameBoard } from "./game-board";
import { GameResult } from "./game-result";
import type { GameProps, Outcome } from "./types";

// A heart, centred on (0,0), about 130 wide.
const HEART = "M0,62 C-88,0 -78,-62 -38,-62 C-18,-62 -4,-50 0,-38 C4,-50 18,-62 38,-62 C78,-62 88,0 0,62 Z";

/** One ECG beat (P wave, QRS spike, T wave) centred on cx, as polyline points along baseline y. */
const BEAT: Array<[number, number]> = [[-9, 0], [-6, -3], [-4, 0], [-2.5, 3], [0, -28], [2.5, 10], [4, 0], [7, -4], [9, 0]];

/** A flatline from x0 to x1 with a beat at each x in `beats` (must be ascending). */
function ecgPath(beats: number[], y: number, x0: number, x1: number) {
  let d = `M${x0},${y}`;
  for (const cx of beats) {
    for (const [dx, dy] of BEAT) d += ` L${(cx + dx).toFixed(1)},${(y + dy).toFixed(1)}`;
  }
  return `${d} L${x1},${y}`;
}

export default function TempoGame({ difficulty, seed, maxPoints, onComplete }: GameProps) {
  const target = useMemo(() => {
    const rng = makeRng(`${seed}:tempo:${difficulty}`);
    let value: number;
    if (difficulty === 0) {
      value = 1 + Math.floor(rng() * 4); // 1–4, but 1 is excluded below
    } else if (difficulty === 1) {
      value = 1 + Math.floor(rng() * 8) / 2; // 1–4.5 in 0.5 steps
    } else {
      const lo = [0, 0, 0.8, 0.6, 0.5][difficulty] ?? 0.5;
      const hi = [0, 0, 4.8, 5, 5][difficulty] ?? 5;
      value = Math.round((lo + rng() * (hi - lo)) * 10) / 10;
    }
    if (value === 1) {
      value = rng() < 0.5 ? 0.8 : 1.2;
    }
    return value;
  }, [seed, difficulty]);
  const need = Math.max(5, Math.min(14, Math.ceil(target * 4) + 1));

  const [taps, setTaps] = useState<number[]>([]);
  const [lightOn, setLightOn] = useState(false);
  const [started, setStarted] = useState(false);
  const [result, setResult] = useState<(Outcome & { times: number[] }) | null>(null);
  const tapsRef = useRef<number[]>([]);
  const finished = useRef(false);

  const tap = useCallback(() => {
    if (finished.current) return;
    setStarted(true);
    setLightOn(false);
    const next = [...tapsRef.current, performance.now()];
    tapsRef.current = next;
    setTaps(next);
    if (next.length < need) return;
    finished.current = true;
    const span = (next[next.length - 1] - next[0]) / 1000;
    const rate = (next.length - 1) / span;
    setResult({
      times: next.map((t) => (t - next[0]) / 1000),
      accuracy: accuracyFromError(Math.abs(rate - target) / target, 0.3 - difficulty * 0.04),
      detail: `Your heart averaged ${rate.toFixed(2)} beats per second. The target was ${target.toFixed(1)}.`,
    });
  }, [need, target, difficulty]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      event.preventDefault();
      tap();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tap]);

  useEffect(() => {
    if (result || started) return;
    let offTimer: number | null = null;
    const interval = window.setInterval(() => {
      setLightOn(true);
      if (offTimer !== null) window.clearTimeout(offTimer);
      offTimer = window.setTimeout(() => setLightOn(false), 140);
    }, 1000);
    return () => {
      window.clearInterval(interval);
      if (offTimer !== null) window.clearTimeout(offTimer);
    };
  }, [result, started]);

  const ring = (i: number) => {
    const a = (i / need) * Math.PI * 2 - Math.PI / 2;
    return { x: 180 + Math.cos(a) * 150, y: 180 + Math.sin(a) * 150 };
  };

  let board;
  if (result) {
    // Two ECG strips on a shared timeline: the target heartbeat (green) vs. yours (white).
    const idealSpan = (need - 1) / target;
    const span = Math.max(idealSpan, result.times[result.times.length - 1]);
    const x = (t: number) => 30 + (t / span) * 300;
    board = (
      <GameBoard label="Heartbeat">
        <text x="30" y="98" className="board-label" fontSize="13">Target heartbeat: {target.toFixed(1)}/s</text>
        <path d={ecgPath(Array.from({ length: need }, (_, i) => x(i / target)), 140, 30, 330)} className="hb-trace target" />
        <text x="30" y="218" className="board-label" fontSize="13">Your heartbeat</text>
        <path d={ecgPath(result.times.map(x), 260, 30, 330)} className="hb-trace you" />
      </GameBoard>
    );
  } else {
    // The trace fills in left to right, one beat per tap.
    const slot = (i: number) => 40 + (i * 280) / (need - 1);
    board = (
      <GameBoard label="Heartbeat" onPointerDown={() => tap()}>
        <g transform="translate(180 158)">
          {taps.length > 0 && <path key={`ripple-${taps.length}`} d={HEART} className="hb-ripple" />}
          <g key={taps.length} className={taps.length > 0 ? "hb-beat" : undefined}>
            <path d={HEART} className={lightOn ? "hb-heart guide" : "hb-heart"} />
          </g>
          <text x="0" y="14" textAnchor="middle" className="hb-count">{taps.length === 0 ? "TAP" : `${taps.length}/${need}`}</text>
        </g>
        <line x1="30" y1="290" x2="330" y2="290" className="hb-baseline" />
        {Array.from({ length: need }, (_, i) => (
          i >= taps.length && <circle key={i} cx={slot(i)} cy="290" r="2.5" className="tempo-pip" />
        ))}
        {taps.length > 0 && <path d={ecgPath(taps.map((_, i) => slot(i)), 290, 30, slot(taps.length - 1) + 14)} className="hb-trace you" />}
      </GameBoard>
    );
  }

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

  return (
    <div className="game-content">
      <p className="game-prompt">
        Tap the heart at <strong>{target.toFixed(1)} beats per second</strong>.{started ? " Keep the pace on your own." : " Use the pulsing heart as a guide: it beats once per second."}
      </p>
      <div className="countdown idle" aria-hidden="true" />
      {board}
    </div>
  );
}
