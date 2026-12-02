"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { makeRng } from "@/lib/skillion";
import { clamp, GameBoard } from "./game-board";
import { GameResult } from "./game-result";
import type { GameProps, Outcome } from "./types";

/**
 * RINGS — a one-button Super Hexagon.
 *
 * Rings close in on the centre, each with a gap. Hold (or Space) to orbit clockwise, let go to
 * orbit counterclockwise — you never stand still, so weave through each gap. Rings are always
 * the same distance apart; they speed up over time and the gaps get narrower and more awkward.
 */

const CX = 180;
const CY = 180;
const VIEW_R = 180; // rings are clipped to the board circle
const ORBIT = 34; // radius the player orbits at
const PLAYER_R = 4.5;
const THICK = 12; // ring thickness
const SPACING = 82; // constant radial distance between consecutive rings
const SPAWN_R = 270; // new rings appear out here (off the board)
const SPIN = 3.3; // rad/s, same either direction
const COUNTDOWN = 1.2;
const FULL_SCORE_TIME = 30; // reach the final ring for full marks
const FINAL_RING_TIME = 30;

type Ring = { r: number; gaps: number[]; half: number; final?: boolean }; // gap angles and half-width (rad)

type Sim = {
  t: number; // seconds of play (after the countdown)
  angle: number;
  speed: number;
  rings: Ring[];
  clock: number; // total seconds since begin (includes countdown)
  dead: boolean;
  finalRingStarted: boolean;
  spawned: number; // how many planned rings have entered so far
};

const TAU = Math.PI * 2;
const STEP = 1 / 240; // fixed simulation step, so the run is identical at any refresh rate
const PLAN_RINGS = 64; // far more than the ~30 s run can ever reach
const wrap = (a: number) => {
  let x = (a + Math.PI) % TAU;
  if (x < 0) x += TAU;
  return x - Math.PI;
};

const speedAt = (t: number, difficulty: number) => Math.min(95, (78 + difficulty * 6 + t * 3.4) * 0.5);
const halfGapAt = (t: number, difficulty: number) => Math.max(0.8, 1.05 - t * 0.0045 - difficulty * 0.006);

function arcPath(r: number, gaps: number[], half: number) {
  const sorted = gaps.map((gap) => (gap + TAU) % TAU).sort((a, b) => a - b);
  return sorted.map((gap, index) => {
    const nextGap = sorted[(index + 1) % sorted.length] + (index === sorted.length - 1 ? TAU : 0);
    const a0 = gap + half;
    const a1 = nextGap - half;
    const x0 = CX + Math.cos(a0) * r;
    const y0 = CY + Math.sin(a0) * r;
    const x1 = CX + Math.cos(a1) * r;
    const y1 = CY + Math.sin(a1) * r;
    const largeArc = a1 - a0 > Math.PI ? 1 : 0;
    return `M${x0.toFixed(1)},${y0.toFixed(1)} A${r.toFixed(1)},${r.toFixed(1)} 0 ${largeArc} 1 ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }).join(" ");
}

type RingPlan = { gaps: number[]; half: number };

/**
 * The whole ring layout, worked out up front from the seed alone. Ring i's gaps and width depend
 * only on the ring before it and on the (fixed) moment it enters, never on how the player or the
 * device happened to run, so everybody gets the same rings in the same order.
 */
function planRings(seed: string, difficulty: number): RingPlan[] {
  const rng = makeRng(seed);
  const plan: RingPlan[] = [];
  // Time at which ring i enters: ring i appears once the ring before it has travelled in to
  // SPAWN_R, i.e. after the rings have moved (i - 1) * SPACING - 20 in total (rings 0 and 1 are
  // there from the start). Distance moved is the integral of the speed curve.
  const DT = 0.001;
  let t = 0;
  let moved = 0;
  for (let i = 0; i < PLAN_RINGS; i += 1) {
    const need = i < 2 ? 0 : (i - 1) * SPACING - 20;
    while (moved < need) {
      t += DT;
      moved += speedAt(t, difficulty) * DT;
    }
    const speed = speedAt(t, difficulty);
    const r = SPAWN_R - 20 + i * SPACING - moved;
    const half = halfGapAt(t + (r - ORBIT) / speed, difficulty); // gap width when it arrives
    let gap: number;
    if (i === 0) {
      gap = -Math.PI / 2 + (rng() - 0.5) * 0.8;
    } else {
      const previous = plan[i - 1];
      // How far around the player can get between two rings (with margin, since they must also
      // wiggle to stay inside a gap while crossing it).
      const free = (SPACING - THICK - 12) / speed;
      const reach = SPIN * free * 0.6 + half * 0.7;
      const ramp = Math.min(1, 0.4 + t / 35 + difficulty * 0.05);
      const limit = Math.min(Math.PI, reach * ramp);
      // Harder: favour big jumps, and often swing the opposite way to the last jump.
      const size = limit * (0.35 + 0.65 * rng());
      const sign = rng() < 0.5 ? -1 : 1;
      const previousGap = previous.gaps[Math.floor(rng() * previous.gaps.length)];
      gap = previousGap + sign * size;
    }
    const gaps = [wrap(gap)];
    if (rng() < 0.5) {
      const minSeparation = half * 2 + 0.5;
      const offset = minSeparation + rng() * (TAU - minSeparation * 2);
      gaps.push(wrap(gap + offset));
    }
    plan.push({ gaps, half });
  }
  return plan;
}

export default function RingsGame({ difficulty, seed, maxPoints, onComplete }: GameProps) {
  const plan = useMemo(() => planRings(`${seed}:rings:${difficulty}`, difficulty), [seed, difficulty]);

  const sim = useRef<Sim>({
    t: 0,
    angle: -Math.PI / 2,
    speed: speedAt(0, difficulty),
    rings: [],
    clock: 0,
    dead: false,
    finalRingStarted: false,
    spawned: 0,
  });
  const [phase, setPhase] = useState<"ready" | "running" | "done">("ready");
  const [result, setResult] = useState<Outcome | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const frame = useRef<number | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  // Input: any finger/mouse held on the board, or Space held.
  const pointers = useRef<Set<number>>(new Set());
  const keyHeld = useRef(false);

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  useEffect(() => {
    const release = (event: PointerEvent) => { pointers.current.delete(event.pointerId); };
    const clearAll = () => { pointers.current.clear(); keyHeld.current = false; };
    const down = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      event.preventDefault();
      keyHeld.current = true;
    };
    const up = (event: KeyboardEvent) => {
      if (event.code === "Space") keyHeld.current = false;
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clearAll);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clearAll);
    };
  }, []);

  /** Bring in the next planned rings until the outermost one is off the board. */
  const fillRings = (s: Sim) => {
    for (;;) {
      const last = s.rings[s.rings.length - 1];
      if (last && last.r >= SPAWN_R) return;
      const next = plan[s.spawned];
      if (!next) return;
      s.spawned += 1;
      s.rings.push({ r: last ? last.r + SPACING : SPAWN_R - 20, gaps: next.gaps, half: next.half });
    }
  };

  const finish = (time: number, escaped = false) => {
    sim.current.dead = true;
    setPhase("done");
    setResult({
      accuracy: escaped ? 1 : clamp(time / FULL_SCORE_TIME, 0, 1),
      detail: escaped
        ? "You reached the final ring."
        : `You survived ${time.toFixed(1)} seconds.`,
    });
  };

  const begin = () => {
    if (phaseRef.current !== "ready") return;
    setPhase("running");
    const s = sim.current;
    fillRings(s);
    let last = performance.now();
    let owed = 0; // real time not yet simulated
    /** One fixed step of the run. Returns true once it has ended. */
    const step = (dt: number) => {
      s.clock += dt;
      if (s.clock < COUNTDOWN) return false;
      s.t += dt;
      s.speed = speedAt(s.t, difficulty);
      const holding = pointers.current.size > 0 || keyHeld.current;
      s.angle = wrap(s.angle + (holding ? SPIN : -SPIN) * dt);

      if (!s.finalRingStarted && s.t >= FINAL_RING_TIME) {
        s.finalRingStarted = true;
        const outer = s.rings[s.rings.length - 1];
        s.rings.push({
          r: outer ? outer.r + SPACING : SPAWN_R,
          gaps: [],
          half: 0,
          final: true,
        });
      }
      for (const ring of s.rings) ring.r -= s.speed * dt;
      while (s.rings.length && s.rings[0].r + THICK / 2 < ORBIT - 14) s.rings.shift();
      if (!s.finalRingStarted) fillRings(s);

      for (const ring of s.rings) {
        if (Math.abs(ring.r - ORBIT) > THICK / 2 + PLAYER_R - 0.5) continue;
        if (ring.final) {
          finish(s.t, true);
          return true;
        }
        const margin = (PLAYER_R - 0.5) / ORBIT; // the ship is a little wider than a point
        if (ring.gaps.every((gap) => Math.abs(wrap(s.angle - gap)) > ring.half - margin)) {
          finish(s.t);
          return true;
        }
      }
      return false;
    };
    const tick = (now: number) => {
      owed += Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      let ended = false;
      while (owed >= STEP && !ended) {
        owed -= STEP;
        ended = step(STEP);
      }
      redraw();
      if (!ended) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  };

  const s = sim.current;
  const counting = phase === "running" && s.clock < COUNTDOWN;
  const countNumber = Math.max(1, Math.ceil((COUNTDOWN - s.clock) / (COUNTDOWN / 3)));
  const px = CX + Math.cos(s.angle) * ORBIT;
  const py = CY + Math.sin(s.angle) * ORBIT;
  const deg = (s.angle * 180) / Math.PI;

  const board = (
    <GameBoard
      label="Aperture"
      onPointerDown={phase === "done" ? undefined : (event) => {
        pointers.current.add(event.pointerId);
        if (phaseRef.current === "ready") begin();
      }}
    >
      <defs>
        <clipPath id="rings-clip">
          <circle cx={CX} cy={CY} r={VIEW_R} />
        </clipPath>
      </defs>
      <circle cx={CX} cy={CY} r={VIEW_R} className="rings-field" />
      <g clipPath="url(#rings-clip)">
        <circle cx={CX} cy={CY} r={ORBIT} className="rings-orbit" />
        {s.rings.map((ring, i) => (
          ring.final ? (
            <circle key={i} cx={CX} cy={CY} r={ring.r} className="rings-ring rings-ring-final" strokeWidth={THICK} />
          ) : (
            <path key={i} d={arcPath(ring.r, ring.gaps, ring.half)} className="rings-ring" strokeWidth={THICK} />
          )
        ))}
      </g>
      <circle cx={CX} cy={CY} r="3" className="rings-core" />
      <g transform={`translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${deg.toFixed(1)})`}>
        <path d="M6,0 L-4.5,-4.5 L-4.5,4.5 Z" className={`rings-ship${phase === "done" ? " dead" : ""}`} />
      </g>
      {counting && <text x={CX} y={CY + 20} className="conv-count">{countNumber}</text>}
      {phase === "ready" && <text x={CX} y={CY + 4} className="conv-count small">Tap to start</text>}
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

  return (
    <div className="game-content">
      <p className="game-prompt">
        {phase === "running" && !counting
          ? <><strong>{s.t.toFixed(1)}</strong> s</>
          : <><strong>Hold</strong> to spin clockwise, release to spin back. Space works too.</>}
      </p>
      <div className="countdown idle" aria-hidden="true" />
      {board}
      <button type="button" data-start hidden onClick={begin} tabIndex={-1}>Start</button>
    </div>
  );
}
