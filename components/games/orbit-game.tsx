"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { makeRng } from "@/lib/skillion";
import { clamp, GameBoard } from "./game-board";
import { GameResult } from "./game-result";
import type { GameProps, Outcome } from "./types";

/**
 * ORBIT — your dot circles a planet. Tap to flip between the inner and outer ring.
 *
 * Debris drifts in from the edge of the board on both rings, spiralling slowly towards the
 * planet, so every rock crosses the outer ring and then the inner one. The dot keeps the same
 * ground speed on either ring, which means it sweeps round faster on the inner ring; switching
 * rings is how you dodge. Debris gets faster and denser over time, while score approaches (but
 * never reaches) the maximum.
 */

const CX = 180;
const CY = 180;
const VIEW_R = 180; // everything is clipped to the board circle
const PLANET_R = 26;
const INNER_R = 68;
const OUTER_R = 122;
const DOT_R = 4.5;
const DOT_SPEED = 112; // px/s along the ring, same on both rings
const SWITCH_SPEED = 430; // px/s while hopping between rings
const SPAWN_R = 208; // debris is born just outside the board
const COUNTDOWN = 1.2;
const PACING_SCALE = 0.7;
const SCORE_TIME_CONSTANT = 19 * PACING_SCALE;
const START_ANGLE = -Math.PI / 2; // seconds to approach the point ceiling

const TAU = Math.PI * 2;
const STEP = 1 / 240; // fixed simulation step, so the run is identical at any refresh rate

export type Rock = {
  r: number; // distance from the planet
  a: number; // angle around the planet
  vr: number; // inward speed (px/s)
  va: number; // spiral speed (rad/s)
  size: number;
  spin: number;
  rot: number;
  shape: string; // SVG polygon points around (0,0)
};

export type OrbitSim = {
  t: number; // seconds of play (after the countdown)
  clock: number; // seconds since begin (includes countdown)
  angle: number; // the dot, clockwise (SVG angles grow clockwise)
  radius: number; // current radius, between the two rings while hopping
  target: number; // ring radius the dot is heading to
  rocks: Rock[];
  nextSpawn: number;
  trail: Array<{ x: number; y: number }>;
  dead: boolean;
};

export function createOrbitSim(): OrbitSim {
  return {
    t: 0,
    clock: 0,
    angle: START_ANGLE,
    radius: OUTER_R,
    target: OUTER_R,
    rocks: [],
    nextSpawn: 1.75 * PACING_SCALE,
    trail: [],
    dead: false,
  };
}

const rockSpeed = (t: number, difficulty: number) => {
  const start = 34 + difficulty * 5;
  return start + (115 - start) * (1 - Math.exp(-t / (42 * PACING_SCALE)));
};
const spawnGap = (t: number, difficulty: number) =>
  0.3 + (1.75 - difficulty * 0.09 - 0.3) * Math.exp(-t / (25 * PACING_SCALE));
const aimChanceAt = (t: number, difficulty: number) =>
  0.72 - (0.72 - (0.4 + difficulty * 0.02)) * Math.exp(-t / (45 * PACING_SCALE));

function makeShape(size: number, rng: () => number) {
  const points = 7;
  return Array.from({ length: points }, (_, i) => {
    const a = (i / points) * TAU;
    const d = size * (0.7 + rng() * 0.45);
    return `${(Math.cos(a) * d).toFixed(1)},${(Math.sin(a) * d).toFixed(1)}`;
  }).join(" ");
}

function spawnRock(s: OrbitSim, rng: () => number, difficulty: number) {
  const vr = rockSpeed(s.t, difficulty) * (0.85 + rng() * 0.35);
  const va = (rng() - 0.5) * 0.5;
  const size = 4.5 + rng() * 3.5;
  let a = rng() * TAU;
  // Many rocks are thrown at where a dot would be if it had stayed on one ring all game, so
  // never switching rings doesn't work. This deliberately ignores where the player actually is:
  // every player faces exactly the same rocks at exactly the same moments.
  const aimChance = aimChanceAt(s.t, difficulty);
  if (rng() < aimChance) {
    const ring = rng() < 0.5 ? INNER_R : OUTER_R;
    const arrive = (SPAWN_R - ring) / vr;
    const there = START_ANGLE + (DOT_SPEED / ring) * (s.t + arrive);
    a = there - va * arrive + (rng() - 0.5) * 0.9;
  }
  s.rocks.push({
    r: SPAWN_R,
    a,
    vr,
    va,
    size,
    spin: (rng() - 0.5) * 3,
    rot: rng() * 360,
    shape: makeShape(size, rng),
  });
}

/** Advance the simulation by dt seconds. `flip` is true on the frame the player tapped. */
export function stepOrbit(s: OrbitSim, dt: number, rng: () => number, difficulty: number, flip: boolean) {
  s.clock += dt;
  const live = s.clock >= COUNTDOWN;
  if (live) s.t += dt;

  if (live) {
    s.nextSpawn -= dt;
    while (s.nextSpawn <= 0) {
      spawnRock(s, rng, difficulty);
      s.nextSpawn += spawnGap(s.t, difficulty) * (0.75 + rng() * 0.5);
    }

    if (flip) s.target = s.target === OUTER_R ? INNER_R : OUTER_R;
    const move = SWITCH_SPEED * dt;
    s.radius += clamp(s.target - s.radius, -move, move);
    s.angle = (s.angle + (DOT_SPEED / s.radius) * dt) % TAU;
  }

  for (const rock of s.rocks) {
    rock.r -= rock.vr * dt;
    rock.a += rock.va * dt;
    rock.rot += rock.spin * 57.3 * dt;
  }
  s.rocks = s.rocks.filter((rock) => rock.r > PLANET_R + 1);

  const dx = Math.cos(s.angle) * s.radius;
  const dy = Math.sin(s.angle) * s.radius;

  if (!live) return;
  for (const rock of s.rocks) {
    const rx = Math.cos(rock.a) * rock.r;
    const ry = Math.sin(rock.a) * rock.r;
    const hit = rock.size * 0.8 + DOT_R;
    if ((rx - dx) ** 2 + (ry - dy) ** 2 < hit * hit) {
      s.dead = true;
      return;
    }
  }
}

export default function OrbitGame({ difficulty, seed, maxPoints, onComplete }: GameProps) {
  // One generator for the whole run, created once. Rocks are drawn from it in spawn order, and
  // spawns happen on a fixed-step clock, so the sequence is the same for everyone.
  const [rng] = useState(() => makeRng(`${seed}:orbit:${difficulty}`));

  const sim = useRef<OrbitSim>(createOrbitSim());
  const [phase, setPhase] = useState<"ready" | "running" | "done">("ready");
  const [result, setResult] = useState<Outcome | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const frame = useRef<number | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const flipQueued = useRef(false);

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  // Space / arrow keys flip rings too.
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code !== "Space" && event.code !== "ArrowUp" && event.code !== "ArrowDown") return;
      event.preventDefault();
      if (!event.repeat) flipQueued.current = true;
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);

  const finish = (time: number) => {
    sim.current.dead = true;
    setPhase("done");
    const pointCeiling = Math.max(0, maxPoints - 10);
    const accuracy = (pointCeiling / maxPoints) * (1 - Math.exp(-time / SCORE_TIME_CONSTANT));
    setResult({
      accuracy,
      detail: `You survived ${time.toFixed(1)} seconds.`,
    });
  };

  const begin = () => {
    if (phaseRef.current !== "ready") return;
    setPhase("running");
    const s = sim.current;
    let last = performance.now();
    let owed = 0; // real time not yet simulated
    const tick = (now: number) => {
      owed += Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      while (owed >= STEP && !s.dead) {
        owed -= STEP;
        const flip = flipQueued.current;
        flipQueued.current = false;
        stepOrbit(s, STEP, rng, difficulty, flip);
      }
      // The dot's trail is purely cosmetic, so it follows the display rather than the sim.
      s.trail.push({ x: CX + Math.cos(s.angle) * s.radius, y: CY + Math.sin(s.angle) * s.radius });
      if (s.trail.length > 16) s.trail.shift();
      redraw();
      if (s.dead) {
        finish(s.t);
        return;
      }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  };

  const s = sim.current;
  const counting = phase === "running" && s.clock < COUNTDOWN;
  const countNumber = Math.max(1, Math.ceil((COUNTDOWN - s.clock) / (COUNTDOWN / 3)));
  const px = CX + Math.cos(s.angle) * s.radius;
  const py = CY + Math.sin(s.angle) * s.radius;
  const trail = s.trail.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const board = (
    <GameBoard
      label="Orbit"
      onPointerDown={phase === "done" ? undefined : () => {
        if (phaseRef.current === "ready") begin();
        else flipQueued.current = true;
      }}
    >
      <defs>
        <clipPath id="orbit-clip">
          <circle cx={CX} cy={CY} r={VIEW_R} />
        </clipPath>
      </defs>
      <circle cx={CX} cy={CY} r={VIEW_R} className="orbit-field" />
      <circle cx={CX} cy={CY} r={INNER_R} className="orbit-lane" />
      <circle cx={CX} cy={CY} r={OUTER_R} className="orbit-lane" />
      <circle cx={CX} cy={CY} r={PLANET_R} className="orbit-planet" />
      <g clipPath="url(#orbit-clip)">
        {s.rocks.map((rock, i) => (
          <polygon
            key={i}
            points={rock.shape}
            className="orbit-rock"
            transform={`translate(${(CX + Math.cos(rock.a) * rock.r).toFixed(1)} ${(CY + Math.sin(rock.a) * rock.r).toFixed(1)}) rotate(${rock.rot.toFixed(0)})`}
          />
        ))}
      </g>
      {trail && <polyline points={trail} className="orbit-trail" />}
      <circle cx={px} cy={py} r={DOT_R} className={`orbit-dot${phase === "done" && !(result && result.accuracy >= 1) ? " dead" : ""}`} />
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
          : <><strong>Tap</strong> to switch between the inner and outer ring. Space works too.</>}
      </p>
      <div className="countdown idle" aria-hidden="true" />
      {board}
      <button type="button" data-start hidden onClick={begin} tabIndex={-1}>Start</button>
    </div>
  );
}
