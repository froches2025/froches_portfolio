import { describe, expect, it } from "vitest";
import {
  AUTOPLAY_INTERVAL_MS,
  isPlaying,
  shouldAutoplay,
  type AutoplayState,
} from "@/lib/motion/autoplay";

const base: AutoplayState = {
  slideCount: 3,
  choice: "auto",
  reducedMotion: false,
  hovered: false,
  keyboardFocus: false,
  onScreen: true,
  pageVisible: true,
};

describe("gallery autoplay rules (FR-2.4)", () => {
  it("advances every 5 seconds", () => {
    expect(AUTOPLAY_INTERVAL_MS).toBe(5000);
  });

  it("runs by default with two or more images", () => {
    expect(shouldAutoplay(base)).toBe(true);
    expect(shouldAutoplay({ ...base, slideCount: 2 })).toBe(true);
  });

  it.each([0, 1])(
    "never runs with %i images, even after Play",
    (slideCount) => {
      expect(shouldAutoplay({ ...base, slideCount })).toBe(false);
      expect(shouldAutoplay({ ...base, slideCount, choice: "playing" })).toBe(
        false,
      );
    },
  );

  it.each([
    ["hovered", { hovered: true }],
    ["keyboard focus is inside", { keyboardFocus: true }],
    ["off screen", { onScreen: false }],
    ["the tab is hidden", { pageVisible: false }],
    ["paused", { choice: "paused" as const }],
  ])("does not run while %s", (_, change) => {
    expect(shouldAutoplay({ ...base, ...change })).toBe(false);
  });

  it("does not run after Play while hovered, focused, off screen or hidden", () => {
    const played = { ...base, choice: "playing" as const };
    expect(shouldAutoplay({ ...played, hovered: true })).toBe(false);
    expect(shouldAutoplay({ ...played, keyboardFocus: true })).toBe(false);
    expect(shouldAutoplay({ ...played, onScreen: false })).toBe(false);
    expect(shouldAutoplay({ ...played, pageVisible: false })).toBe(false);
  });

  it("starts off under reduced motion, and Play still starts it", () => {
    expect(shouldAutoplay({ ...base, reducedMotion: true })).toBe(false);
    expect(
      shouldAutoplay({ ...base, reducedMotion: true, choice: "playing" }),
    ).toBe(true);
  });

  it("shows Pause only while playing is chosen or the default", () => {
    expect(isPlaying("auto", false)).toBe(true);
    expect(isPlaying("auto", true)).toBe(false);
    expect(isPlaying("playing", true)).toBe(true);
    expect(isPlaying("paused", false)).toBe(false);
  });
});
