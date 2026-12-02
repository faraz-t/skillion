"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { makeRng } from "@/lib/skillion";
import { Countdown, GameBoard } from "./game-board";
import { GameResult } from "./game-result";
import type { GameProps, Outcome } from "./types";

const SHOW_MS = 2000; // how long each word stays up before it counts as a miss
const GAP_MS = 220; // brief blank between words so a repeated word still reads as a new flash
const REPEAT_CHANCE = 0.45; // chance that the next word is one you've already seen
const SCORE_SCALE = 20; // streak at which you've earned ~63% of the points

/**
 * Diminishing returns: every extra correct answer is worth less than the one before it.
 * 5 → 22%, 10 → 39%, 20 → 63%, 40 → 86%, 60 → 95%.
 */
export function streakAccuracy(streak: number) {
  return 1 - Math.exp(-streak / SCORE_SCALE);
}

const WORD_BANK = `
anchor apple arrow attic badge bakery banjo barrel basket beacon bell berry bicycle biscuit blanket
blossom boat bolt bottle bounce bridge bronze bucket button cabin cactus camel candle canyon carpet
castle cellar chair chalk cherry chimney cinder circus clock cloud clover coconut comet compass copper
coral cotton cradle crayon crown crystal curtain daisy desert diamond dolphin dragon drawer drum eagle
ember engine fabric falcon feather fiddle forest fossil fountain garden garlic ginger glacier goblet
granite gravel hammer harbor hazel helmet hickory hollow honey horizon island ivory jacket jelly jungle
kettle kitten ladder lagoon lantern lemon lizard locket magnet mango maple marble meadow mirror mitten
monkey moss mountain mustard needle nickel noodle oasis olive onion orchid otter oyster paddle pagoda
palace pancake parrot peanut pebble pepper piano pickle pillow pirate planet plum pocket pollen pond
poppy puddle pumpkin puzzle quartz rabbit radish raven ribbon river rocket saddle saffron sailor salmon
sandal satin scarf shadow shovel signal silver sketch slipper spider spiral spoon sponge squirrel stable
statue sunset swamp table teapot thimble thunder ticket timber tomato trumpet tunnel turtle umbrella
valley velvet violin walnut wagon whistle willow window winter wizard wolf yogurt zebra zipper
bamboo bishop blizzard bonfire bramble buffalo cannon canoe carrot cavern cheese cobweb cookie cricket
dagger dandelion dinner dune elbow elevator emerald fender ferry flannel flute gadget galaxy gargoyle
gazelle glove goose gopher harp hedgehog hornet icicle igloo jigsaw kayak kernel knight lava lobster
lotus mammoth marsh melon meteor muffin nectar nutmeg oven paprika pasture pelican pepperoni pewter
pigeon pretzel prism pudding quill radar raisin reef rhubarb saucer scooter sequin shell sorbet
sparrow stirrup tadpole tambourine tangerine tortoise trellis tulip vanilla vortex waffle walrus
`
  .split(/\s+/)
  .filter((word) => word.length > 0 && word.length <= 9);

type Trial = { word: string; seen: boolean };

const MAX_TRIALS = 1000; // far beyond any realistic streak (each word takes up to 2 s)

/**
 * The entire word sequence, worked out up front from the seed alone. Which word comes next and
 * whether it is a repeat never depends on how the player is doing, so everybody sees the same
 * words in the same order.
 */
function buildTrials(seed: string): Trial[] {
  const rng = makeRng(seed);
  const unique = Array.from(new Set(WORD_BANK));
  for (let i = unique.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [unique[i], unique[j]] = [unique[j], unique[i]];
  }
  const trials: Trial[] = [];
  const seenList: string[] = [];
  let nextFresh = 0;
  while (trials.length < MAX_TRIALS) {
    if (seenList.length > 0 && (rng() < REPEAT_CHANCE || nextFresh >= unique.length)) {
      trials.push({ word: seenList[Math.floor(rng() * seenList.length)], seen: true });
    } else {
      const word = unique[nextFresh % unique.length];
      nextFresh += 1;
      trials.push({ word, seen: false });
      seenList.push(word);
    }
  }
  return trials;
}

export default function SeenUnseenGame({ difficulty, seed, maxPoints, onComplete }: GameProps) {
  const trials = useMemo(() => buildTrials(`${seed}:seen-unseen:${difficulty}`), [seed, difficulty]);

  const [phase, setPhase] = useState<"ready" | "running" | "done">("ready");
  const [trial, setTrial] = useState<Trial | null>(null);
  const [round, setRound] = useState(0);
  const [streak, setStreak] = useState(0);
  const [result, setResult] = useState<Outcome | null>(null);
  const [lastTrial, setLastTrial] = useState<Trial | null>(null);

  const nextIndex = useRef(0);
  const current = useRef<Trial | null>(null);
  const streakRef = useRef(0);
  const finished = useRef(false);
  const timer = useRef<number | null>(null);

  const clearTimer = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };

  useEffect(() => () => clearTimer(), []);

  const finish = useCallback((answered: Trial, reason: "wrong" | "timeout", said: boolean | null) => {
    if (finished.current) return;
    finished.current = true;
    clearTimer();
    current.current = null;
    const count = streakRef.current;
    const truth = answered.seen ? "seen" : "unseen";
    const detail =
      reason === "timeout"
        ? `Time ran out on "${answered.word}" (it was ${truth}). Streak: ${count}.`
        : `You said ${said ? "seen" : "unseen"}, but "${answered.word}" was ${truth}. Streak: ${count}.`;
    setLastTrial(answered);
    setTrial(null);
    setPhase("done");
    setResult({ accuracy: streakAccuracy(count), detail });
  }, []);

  const showNext = useCallback(() => {
    if (finished.current) return;
    const next = trials[nextIndex.current];
    if (!next) {
      // Cleared every word: the run simply ends here.
      finished.current = true;
      clearTimer();
      current.current = null;
      setTrial(null);
      setPhase("done");
      setResult({
        accuracy: streakAccuracy(streakRef.current),
        detail: `You got through all ${trials.length} words. Streak: ${streakRef.current}.`,
      });
      return;
    }
    nextIndex.current += 1;
    current.current = next;
    setTrial(next);
    setRound((value) => value + 1);
    clearTimer();
    timer.current = window.setTimeout(() => finish(next, "timeout", null), SHOW_MS);
  }, [trials, finish]);

  const answer = useCallback((saidSeen: boolean) => {
    const shown = current.current;
    if (!shown || finished.current) return;
    clearTimer();
    if (saidSeen !== shown.seen) {
      finish(shown, "wrong", saidSeen);
      return;
    }
    streakRef.current += 1;
    setStreak(streakRef.current);
    current.current = null;
    setTrial(null);
    timer.current = window.setTimeout(showNext, GAP_MS);
  }, [finish, showNext]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const key = event.key.toLowerCase();
      if (key === "s" || key === "arrowleft") {
        event.preventDefault();
        answer(true);
      } else if (key === "u" || key === "arrowright") {
        event.preventDefault();
        answer(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answer]);

  const start = () => {
    if (phase !== "ready") return;
    finished.current = false;
    streakRef.current = 0;
    nextIndex.current = 0;
    setStreak(0);
    setPhase("running");
    showNext();
  };

  const shownWord = trial ?? lastTrial;
  const board = (
    <GameBoard label="Seen Unseen">
      <rect x="0" y="0" width="360" height="360" className="seen-field" />
      {shownWord && (
        <text
          x="180"
          y="190"
          textAnchor="middle"
          className={`seen-word${result ? " revealed" : ""}`}
        >
          {shownWord.word}
        </text>
      )}
      {phase === "running" && !trial && (
        <text x="180" y="190" textAnchor="middle" className="seen-dots">
          ···
        </text>
      )}
      <text x="180" y="40" textAnchor="middle" className="seen-streak">
        {streak}
      </text>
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
        {phase === "ready"
          ? <>Has the word shown up before? Answer in 2 seconds. One mistake ends the run.</>
          : <>Streak <strong>{streak}</strong>. Seen it before?</>}
      </p>
      {phase === "running" && trial
        ? <Countdown key={round} seconds={SHOW_MS / 1000} />
        : <div className="countdown idle" aria-hidden="true" />}
      {board}
      {phase === "ready" ? (
        <button type="button" className="primary-button" data-start="" onClick={start}>
          Start
        </button>
      ) : (
        <div className="seen-buttons">
          <button type="button" className="primary-button" disabled={!trial} onClick={() => answer(true)}>
            Seen
          </button>
          <button type="button" className="primary-button" disabled={!trial} onClick={() => answer(false)}>
            Unseen
          </button>
        </div>
      )}
    </div>
  );
}
