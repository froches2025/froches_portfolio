// Case-study gallery autoplay (FR-2.4). Pure, so every rule is unit tested;
// the Gallery component only reports what is happening.

export const AUTOPLAY_INTERVAL_MS = 5000;

// "auto" until the visitor acts: Pause, Play, touch, a swipe or the arrows.
export type AutoplayChoice = "auto" | "playing" | "paused";

export type AutoplayState = {
  slideCount: number;
  choice: AutoplayChoice;
  /** prefers-reduced-motion or a low-power device (NFR-2). */
  reducedMotion: boolean;
  hovered: boolean;
  /** Keyboard focus inside the gallery, other than on Pause/Play itself. */
  keyboardFocus: boolean;
  onScreen: boolean;
  pageVisible: boolean;
};

// Whether the Pause/Play button shows Pause. Under reduced motion autoplay is
// off by default, but Play still starts it (approved 11 Dec 2026).
export function isPlaying(
  choice: AutoplayChoice,
  reducedMotion: boolean,
): boolean {
  if (choice === "auto") return !reducedMotion;
  return choice === "playing";
}

// Whether the timer runs now. Hover and keyboard focus pause it only while
// they last; being off screen or in a hidden tab does the same.
export function shouldAutoplay(state: AutoplayState): boolean {
  if (state.slideCount < 2) return false;
  if (!isPlaying(state.choice, state.reducedMotion)) return false;
  return (
    !state.hovered &&
    !state.keyboardFocus &&
    state.onScreen &&
    state.pageVisible
  );
}
