"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { accuracyFromError, makeRng } from "@/lib/skillion";
import { boardPoint, GameBoard } from "./game-board";
import { GameResult } from "./game-result";
import type { GameProps, Outcome, Point } from "./types";

/**
 * RICOCHET — a one-shot gravity bank shot.
 *
 * You launch a ball from near the top of the arena. Gravity pulls it down, it bounces off the
 * walls and the obstacles in between, and the shot ends the instant it touches the ground.
 * Land it on the target on the floor: score = how far from the target's centre it came down.
 */

const ARENA = { left: 20, right: 340, top: 50, bottom: 330 };
const TARGET_HALF = 13; // half-width of the target on the floor
const BALL_RADIUS = 5;
const MIN_AIM = 14; // pointer must be this far from the launcher to count as aiming
const GRAVITY = 600; // px/s²
const LAUNCH_SPEED = 440; // px/s
const RESTITUTION = 0.82; // fraction of speed kept on a bounce
const DT = 1 / 240; // physics step (the same one is used to plan and to play back)
const MAX_TIME = 14; // seconds before a ball that never reaches the floor is called
const MAX_BOUNCES = 40;
const SWEEP = 720; // aim angles tried when checking a puzzle is solvable
const OBSTACLES = [2, 3, 3, 4, 4];
const MIN_BOUNCES = [1, 1, 2, 2, 2]; // fewest bounces any winning shot may need

type Wall = { a: Point; b: Point; box?: { x0: number; y0: number; x1: number; y1: number } };
type Puzzle = {
  launcher: Point;
  target: number; // x of the target centre on the floor
  walls: Wall[]; // arena sides + ceiling first (3), then obstacles
  solution: Point[]; // a shot that lands in the target's centre
};
type Shot = {
  points: Point[]; // one point per physics step
  end: Point;
  landed: boolean; // reached the floor (otherwise it timed out / got stuck)
  bounces: number;
  firstBounce: number; // index in `points` of the first bounce, or -1
};
type Flight = { shot: Shot; step: number };
type Finished = Outcome & { shot: Shot };

// ───────────────────────── geometry & physics ─────────────────────────

const ARENA_WALLS: Wall[] = [
  { a: { x: ARENA.left, y: ARENA.bottom }, b: { x: ARENA.left, y: ARENA.top } },
  { a: { x: ARENA.left, y: ARENA.top }, b: { x: ARENA.right, y: ARENA.top } },
  { a: { x: ARENA.right, y: ARENA.top }, b: { x: ARENA.right, y: ARENA.bottom } },
];
const FLOOR_Y = ARENA.bottom - BALL_RADIUS;

/** Bounding box of a wall, grown by the ball radius, for a cheap "is the ball near it?" test. */
const boxOf = (wall: Wall) => ({
  x0: Math.min(wall.a.x, wall.b.x) - BALL_RADIUS,
  y0: Math.min(wall.a.y, wall.b.y) - BALL_RADIUS,
  x1: Math.max(wall.a.x, wall.b.x) + BALL_RADIUS,
  y1: Math.max(wall.a.y, wall.b.y) + BALL_RADIUS,
});

const dist = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;

/** Closest point to `p` on segment a→b. */
function closestOnSegment(p: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq));
  return { x: a.x + dx * t, y: a.y + dy * t };
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point) {
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const denom = cross(r.x, r.y, s.x, s.y);
  if (Math.abs(denom) < 1e-9) return false;
  const t = cross(c.x - a.x, c.y - a.y, s.x, s.y) / denom;
  const u = cross(c.x - a.x, c.y - a.y, r.x, r.y) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

/**
 * Fly a ball from `launcher` at `angle` under gravity. Walls bounce it (losing a little energy);
 * the first touch of the floor ends the shot. Deterministic, so the preview, the solver and the
 * animation all agree. Set `stopAfterBounce` to cut the simulation a little after the first bounce.
 */
function simulate(launcher: Point, angle: number, walls: Wall[], stopAfterBounce = Infinity): Shot {
  let x = launcher.x;
  let y = launcher.y;
  let vx = Math.cos(angle) * LAUNCH_SPEED;
  let vy = Math.sin(angle) * LAUNCH_SPEED;
  const points: Point[] = [{ x, y }];
  let bounces = 0;
  let firstBounce = -1;
  let cooldown = 0;
  const maxSteps = Math.round(MAX_TIME / DT);

  for (let step = 0; step < maxSteps; step += 1) {
    vy += GRAVITY * DT;
    x += vx * DT;
    y += vy * DT;

    if (y >= FLOOR_Y) {
      // Interpolate back to the exact floor contact for a clean landing spot.
      const over = y - FLOOR_Y;
      const back = vy > 0 ? over / vy : 0;
      x -= vx * back;
      y = FLOOR_Y;
      points.push({ x, y });
      return { points, end: { x, y }, landed: true, bounces, firstBounce };
    }

    for (const wall of walls) {
      const box = wall.box ?? (wall.box = boxOf(wall));
      if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) continue; // nowhere near this wall
      const c = closestOnSegment({ x, y }, wall.a, wall.b);
      const dx = x - c.x;
      const dy = y - c.y;
      const d = Math.hypot(dx, dy);
      if (d >= BALL_RADIUS) continue;
      let nx: number;
      let ny: number;
      if (d > 1e-6) {
        nx = dx / d;
        ny = dy / d;
      } else {
        // Centre exactly on the wall: use the wall's normal facing against our motion.
        const ex = wall.b.x - wall.a.x;
        const ey = wall.b.y - wall.a.y;
        const len = Math.hypot(ex, ey) || 1;
        nx = -ey / len;
        ny = ex / len;
        if (nx * vx + ny * vy > 0) { nx = -nx; ny = -ny; }
      }
      x = c.x + nx * BALL_RADIUS;
      y = c.y + ny * BALL_RADIUS;
      const into = vx * nx + vy * ny;
      if (into < 0) {
        vx -= (1 + RESTITUTION) * into * nx;
        vy -= (1 + RESTITUTION) * into * ny;
        if (cooldown <= 0) {
          bounces += 1;
          if (firstBounce < 0) firstBounce = points.length;
          cooldown = 6;
        }
      }
    }
    cooldown -= 1;
    points.push({ x, y });
    if (bounces > MAX_BOUNCES) break;
    if (firstBounce >= 0 && points.length - firstBounce > stopAfterBounce) break;
  }
  const end = points[points.length - 1];
  return { points, end, landed: false, bounces, firstBounce };
}

/** How far (px) a finished shot is from the target centre. */
function missBy(shot: Shot, target: number) {
  return shot.landed ? Math.abs(shot.end.x - target) : dist(shot.end, { x: target, y: ARENA.bottom });
}

/** Sweep every aim angle: is there a winning shot, how many bounces does it need, is it wide enough? */
function solve(launcher: Point, target: number, walls: Wall[]) {
  let best = { error: Infinity, angle: 0, bounces: 0 };
  let wide = 0;
  let directHit = false;
  let fewestBounces = Infinity;
  for (let i = 0; i < SWEEP; i += 1) {
    const angle = (i / SWEEP) * Math.PI * 2;
    const shot = simulate(launcher, angle, walls);
    if (!shot.landed) continue;
    const error = Math.abs(shot.end.x - target);
    if (error < best.error) best = { error, angle, bounces: shot.bounces };
    if (error <= TARGET_HALF) {
      wide += 1;
      fewestBounces = Math.min(fewestBounces, shot.bounces);
    }
    // A shot that lands near the target without touching anything would make it too easy.
    if (shot.bounces === 0 && error <= TARGET_HALF + 30) directHit = true;
  }
  return { ...best, wide, directHit, fewestBounces };
}

function makePuzzle(seed: string, difficulty: number): Puzzle {
  const rng = makeRng(`${seed}:ricochet-g:${difficulty}`);
  const minBounces = MIN_BOUNCES[difficulty] ?? 2;
  const inside = (p: Point, margin: number) =>
    p.x >= ARENA.left + margin && p.x <= ARENA.right - margin && p.y >= ARENA.top + margin && p.y <= ARENA.bottom - margin;
  const clearOf = (wall: Wall, p: Point, gap: number) => dist(closestOnSegment(p, wall.a, wall.b), p) >= gap;

  let fallback: Puzzle | null = null;
  let fallbackScore = -Infinity;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const launcher = { x: ARENA.left + 40 + rng() * (ARENA.right - ARENA.left - 80), y: ARENA.top + 24 };
    let target = ARENA.left + 30 + rng() * (ARENA.right - ARENA.left - 60);
    if (Math.abs(target - launcher.x) < 60) target = launcher.x + (launcher.x < 180 ? 1 : -1) * (60 + rng() * 80);
    target = Math.min(ARENA.right - 30, Math.max(ARENA.left + 30, target));

    // Random slanted obstacles in the middle of the arena (never on top of each other).
    const count = OBSTACLES[difficulty] ?? 3;
    const obstacles: Wall[] = [];
    for (let k = 0; k < count * 6 && obstacles.length < count; k += 1) {
      const mid = { x: ARENA.left + 30 + rng() * (ARENA.right - ARENA.left - 60), y: ARENA.top + 70 + rng() * 170 };
      const angle = (rng() - 0.5) * 2.2 + (rng() < 0.5 ? 0 : Math.PI / 2); // anywhere but dead flat is fine
      const reach = 24 + rng() * 30;
      const wall: Wall = {
        a: { x: mid.x - Math.cos(angle) * reach, y: mid.y - Math.sin(angle) * reach },
        b: { x: mid.x + Math.cos(angle) * reach, y: mid.y + Math.sin(angle) * reach },
      };
      if (!inside(wall.a, 10) || !inside(wall.b, 10)) continue;
      if (!clearOf(wall, launcher, 46)) continue;
      if (wall.a.y > ARENA.bottom - 26 || wall.b.y > ARENA.bottom - 26) continue; // keep the landing zone open
      if (obstacles.some((o) => segmentsCross(wall.a, wall.b, o.a, o.b) ||
        !clearOf(o, wall.a, 22) || !clearOf(o, wall.b, 22) || !clearOf(wall, o.a, 22) || !clearOf(wall, o.b, 22))) continue;
      obstacles.push(wall);
    }
    if (obstacles.length < count) continue;

    const walls = [...ARENA_WALLS, ...obstacles];
    const found = solve(launcher, target, walls);
    if (!isFinite(found.error)) continue;
    const puzzle: Puzzle = {
      launcher,
      target,
      walls,
      solution: simulate(launcher, found.angle, walls).points,
    };
    // Rank imperfect puzzles so we always have something sensible to fall back on.
    const score = (found.error <= TARGET_HALF ? 100 : -found.error) - (found.directHit ? 50 : 0) + Math.min(found.wide, 4);
    if (score > fallbackScore) { fallback = puzzle; fallbackScore = score; }
    // Keep puzzles that can be won, can't be won in a straight drop, and aren't a needle.
    if (found.error <= 4 && found.wide >= 2 && !found.directHit && found.fewestBounces >= minBounces) return puzzle;
  }
  return fallback as Puzzle;
}

// ───────────────────────── component ─────────────────────────

export default function RicochetGame({ difficulty, seed, maxPoints, onComplete }: GameProps) {
  const puzzle = useMemo(() => makePuzzle(seed, difficulty), [seed, difficulty]);
  const stub = Math.max(10, 48 - difficulty * 9); // physics steps of the bounce the guide gives away

  const [angle, setAngle] = useState<number | null>(null);
  const [flight, setFlight] = useState<Flight | null>(null);
  const [result, setResult] = useState<Finished | null>(null);
  const dragging = useRef(false);
  const locked = useRef(false);
  const frame = useRef<number | null>(null);

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  // Arrow keys nudge the aim in small steps (Shift = bigger) for fine adjustment.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (locked.current || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
      event.preventDefault();
      const step = ((event.shiftKey ? 1 : 0.2) * Math.PI) / 180;
      setAngle((current) => (current === null ? current : current + (event.key === "ArrowLeft" ? -step : step)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const aimAt = (event: React.PointerEvent<SVGSVGElement>) => {
    const point = boardPoint(event.currentTarget, event);
    const dx = point.x - puzzle.launcher.x;
    const dy = point.y - puzzle.launcher.y;
    if (Math.hypot(dx, dy) < MIN_AIM) return;
    setAngle(Math.atan2(dy, dx));
  };

  const fire = () => {
    if (angle === null || locked.current) return;
    locked.current = true;
    const shot = simulate(puzzle.launcher, angle, puzzle.walls);
    const startedAt = performance.now();
    const lastStep = shot.points.length - 1;
    const rest = 0.35; // seconds the ball rests before the result appears
    const tick = (now: number) => {
      const elapsed = Math.max(0, (now - startedAt) / 1000);
      const step = Math.min(lastStep, Math.floor(elapsed / DT));
      if (elapsed < lastStep * DT + rest) {
        setFlight({ shot, step });
        frame.current = requestAnimationFrame(tick);
        return;
      }
      frame.current = null;
      const error = missBy(shot, puzzle.target);
      let detail: string;
      if (!shot.landed) detail = `The ball never reached the ground, ${error.toFixed(0)} px from the target.`;
      else if (error <= TARGET_HALF) detail = `On target! You landed ${error.toFixed(0)} px from the centre.`;
      else detail = `You landed ${error.toFixed(0)} px from the target's centre.`;
      setResult({ accuracy: accuracyFromError(error, 36 - difficulty * 3), detail, shot });
    };
    setFlight({ shot, step: 0 });
    frame.current = requestAnimationFrame(tick);
  };

  // Preview: the arc up to the first bounce, plus a short stub of what happens after it.
  let preview: Point[] | null = null;
  let impact: Point | null = null;
  if (angle !== null && !flight) {
    const shot = simulate(puzzle.launcher, angle, puzzle.walls, stub);
    preview = shot.points;
    if (shot.firstBounce >= 0) impact = shot.points[shot.firstBounce];
  }

  const flying = flight !== null && !result;
  const finishedShot = result ? result.shot : null;
  const ballAt = finishedShot
    ? finishedShot.end
    : flight ? flight.shot.points[flight.step] : puzzle.launcher;
  const trail = flight ? flight.shot.points.slice(0, flight.step + 1) : null;
  const heading = angle === null ? null : Math.round((((-angle * 180) / Math.PI) % 360 + 360) % 360);
  const points = (list: Point[], every = 4) => {
    const out: string[] = [];
    for (let i = 0; i < list.length; i += every) out.push(`${list[i].x.toFixed(1)},${list[i].y.toFixed(1)}`);
    const last = list[list.length - 1];
    out.push(`${last.x.toFixed(1)},${last.y.toFixed(1)}`);
    return out.join(" ");
  };
  const targetY = ARENA.bottom;

  const board = (
    <GameBoard
      label="Ricochet"
      onPointerDown={!flight ? (event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        dragging.current = true;
        aimAt(event);
      } : undefined}
      onPointerMove={!flight ? (event) => {
        if (dragging.current && event.buttons) aimAt(event);
      } : undefined}
      onPointerUp={() => { dragging.current = false; }}
    >
      <rect
        x={ARENA.left}
        y={ARENA.top}
        width={ARENA.right - ARENA.left}
        height={ARENA.bottom - ARENA.top}
        className="ricochet-arena"
      />

      <text x={ARENA.left} y="30" className="board-hud">
        {result ? (result.shot.landed ? "Landed" : "Stuck") : "Land it on the target"}
      </text>
      <text x={ARENA.right} y="30" textAnchor="end" className="board-hud">
        {result ? `${missBy(result.shot, puzzle.target).toFixed(0)} px off` : heading !== null ? `Aim ${heading}°` : ""}
      </text>

      {puzzle.walls.slice(3).map((wall, index) => (
        <line key={index} x1={wall.a.x} y1={wall.a.y} x2={wall.b.x} y2={wall.b.y} className="ricochet-wall" />
      ))}

      {result && <polyline points={points(puzzle.solution)} className="ricochet-ideal" />}

      {/* The target sits on the floor. */}
      <line x1={puzzle.target - TARGET_HALF} y1={targetY} x2={puzzle.target + TARGET_HALF} y2={targetY} className="ricochet-target" />
      <line x1={puzzle.target} y1={targetY - 9} x2={puzzle.target} y2={targetY} className="ricochet-target-core" />

      {preview && angle !== null && (
        <>
          <polyline points={points(preview.slice(0, impact ? preview.findIndex((p) => p === impact) + 1 : undefined), 6)} className="ricochet-aim" />
          {impact && (
            <>
              <polyline points={points(preview.slice(preview.findIndex((p) => p === impact)), 3)} className="ricochet-stub" />
              <circle cx={impact.x} cy={impact.y} r="4" className="ricochet-impact" />
            </>
          )}
        </>
      )}

      {trail && trail.length > 1 && <polyline points={points(finishedShot ? finishedShot.points : trail)} className="ricochet-path" />}
      {result && result.shot.landed && (
        <line x1={result.shot.end.x} y1={targetY} x2={puzzle.target} y2={targetY} className="ricochet-miss" />
      )}

      <circle cx={puzzle.launcher.x} cy={puzzle.launcher.y} r="11" className="ricochet-launcher" />
      <circle cx={ballAt.x} cy={ballAt.y} r={BALL_RADIUS} className="ricochet-ball" />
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
        Drag to <strong>aim</strong>, then fire. Gravity pulls the ball down as it bounces; it stops when it touches the ground. <strong>Land it on the target.</strong>
      </p>
      {board}
      <button type="button" className="primary-button" disabled={angle === null || flying} onClick={fire}>
        {flying ? "…" : "Fire"}
      </button>
    </div>
  );
}
