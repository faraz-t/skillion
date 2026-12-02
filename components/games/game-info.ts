import type { GameType } from "@/lib/skillion";

export type GameInfo = {
  how: string;
};

export const GAME_INFO: Record<GameType, GameInfo> = {
  count: {
    how: "Count the number of moving dots and the number of still dots.",
  },
  pizza: {
    how: "Increase or decrease the pizza slice by the shown number of degrees.",
  },
  split: {
    how: "Cut off the given percentage.",
  },
  timer: {
    how: "Stop four clocks at their target times. All clocks start together and fade after a few seconds.",
  },
  middle: {
    how: "Tap the center of gravity of all the circles. ",
  },
  rings: {
    how: "Survive as long as you can as rings close in. Hold the screen (or Space) to spin clockwise, release to spin counterclockwise, and slip through the gap in each ring.",
  },
  mines: {
    how: "Invisible mines will briefly flash; try to remember where they were and travel to the goalpost.",
  },
  wheel: {
    how: "Memorize the heights of the bars, then drag each bar to recreate them.",
  },
  tempo: {
    how: "Tap the heart at the right beat. The pulsing guide disappears after your first tap.",
  },
  orbit: {
    how: "Your dot circles a planet, and tapping flips the orbit between inner and outer rings. Debris gets faster and more frequent over time. Survive as long as you can; points keep rising toward the maximum.",
  },
  "sweet-spot": {
    how: "Stop the moving slider at the right spot with a tap, button, or Space.",
  },
  perimeter: {
    how: "Draw a shape with the same perimeter as the given line.",
  },
  color: {
    how: "Memorize the color, then recreate it.",
  },
  landing: {
    how: "Watch the ball's flight. It vanishes mid-air; then mark where you think it will land.",
  },
  lazers: {
    how: "Select a fixed point inside the box, then avoid the reflecting lazers.",
  },
  traveller: {
    how: "Draw one continuous route through every yellow tile in the grid.",
  },
  fill: {
    how: "Water pours into an oddly shaped glass; stop it at the given volume.",
  },
  sonar: {
    how: "Send three sonar pings, then locate the hidden target.",
  },
  echo: {
    how: "A line moves randomly across the screen, pay close attention and recreate it.",
  },
  unfold: {
    how: "A paper is folded twice, then holes are punched; tap where the holes will be after the paper is unfolded twice.",
  },
  reaction: {
    how: "A tile flashes in a 3×3 grid ten times; click each one as quickly as you can, or press the corresponding keyboard button.",
  },
  convergence: {
    how: "Hold to fly up, release to drop; the tunnel keeps closing in, so fly as far as you can before you crash.",
  },
  hovercraft: {
    how: "Tap to jump and grab as many yellow dots as you can before time runs out.",
  },
  "seen-unseen": {
    how: "Words flash one at a time. Tap Seen or Unseen within 2 seconds: has this word shown up before? Build the longest streak you can; one mistake ends the run, and each extra answer is worth a bit less than the last.",
  },
  pillar: {
    how: "Drop the sliding row onto the tower as accurately as possible.",
  },
  luck: {
    how: "You have passed 25 tests of SKILL.\n\nNow, it is time for the ultimate test...\n\nLUCK.",
  },
};
