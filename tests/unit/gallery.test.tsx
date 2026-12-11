import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { Gallery, type GallerySlide } from "@/components/public/gallery";

// embla needs real layout, which jsdom lacks, so a stand-in API drives the
// component: these tests cover our buttons, keys, labels and position text.
let selected = 0;
const listeners = new Map<string, Set<() => void>>();
const emit = (event: string) =>
  listeners.get(event)?.forEach((listener) => listener());
const scrollPrev = vi.fn<(jump?: boolean) => void>(() => move(-1));
const scrollNext = vi.fn<(jump?: boolean) => void>(() => move(1));
function move(step: number) {
  selected = (selected + step + slides.length) % slides.length;
  emit("select");
}
const api = {
  scrollPrev,
  scrollNext,
  selectedScrollSnap: () => selected,
  on: (event: string, listener: () => void) => {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event)!.add(listener);
  },
  off: (event: string, listener: () => void) =>
    listeners.get(event)?.delete(listener),
};
vi.mock("embla-carousel-react", () => ({ default: () => [() => {}, api] }));

let reduced = false;
vi.mock("@/components/motion/motion-preference", () => ({
  useReducedMotionPreference: () => reduced,
}));

vi.mock("next/image", () => ({
  default: (props: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element -- test stand-in for next/image
    <img src={props.src} alt={props.alt} />
  ),
}));

const slides: GallerySlide[] = [
  {
    src: "/a.png",
    alt: "Voice assistant screen",
    caption: "The assistant guides first aid.",
    width: 10,
    height: 10,
  },
  {
    src: "/b.png",
    alt: "Help Finder map",
    caption: null,
    width: 10,
    height: 10,
  },
  {
    src: "/c.png",
    alt: "Hackathon demo",
    caption: "Built at the hackathon.",
    width: 10,
    height: 10,
  },
];

describe("Gallery", () => {
  beforeEach(() => {
    selected = 0;
    reduced = false;
    listeners.clear();
    scrollPrev.mockClear();
    scrollNext.mockClear();
  });
  afterEach(cleanup);

  it("is a labelled carousel with alt text on every slide", () => {
    render(<Gallery title="AidReady" slides={slides} />);
    expect(
      screen.getByRole("region", { name: "AidReady screenshots" }),
    ).toBeTruthy();
    expect(
      screen.getAllByRole("img").map((image) => image.getAttribute("alt")),
    ).toEqual(slides.map((slide) => slide.alt));
    expect(screen.getByText("1 of 3")).toBeTruthy();
    expect(screen.getByText("The assistant guides first aid.")).toBeTruthy();
  });

  it("moves with the next and previous buttons and updates the caption", () => {
    render(<Gallery title="AidReady" slides={slides} />);
    fireEvent.click(screen.getByRole("button", { name: "Next screenshot" }));
    expect(screen.getByText("2 of 3")).toBeTruthy();
    expect(screen.queryByText("The assistant guides first aid.")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Previous screenshot" }),
    );
    expect(screen.getByText("1 of 3")).toBeTruthy();
  });

  it("moves with the arrow keys", () => {
    render(<Gallery title="AidReady" slides={slides} />);
    const region = screen.getByRole("region");
    act(() => {
      fireEvent.keyDown(region, { key: "ArrowRight" });
      fireEvent.keyDown(region, { key: "ArrowRight" });
    });
    expect(screen.getByText("3 of 3")).toBeTruthy();
    act(() => {
      fireEvent.keyDown(region, { key: "ArrowLeft" });
    });
    expect(screen.getByText("2 of 3")).toBeTruthy();
  });

  it("jumps without the scroll animation under reduced motion", () => {
    reduced = true;
    render(<Gallery title="AidReady" slides={slides} />);
    fireEvent.click(screen.getByRole("button", { name: "Next screenshot" }));
    expect(scrollNext).toHaveBeenCalledWith(true);
  });

  it("hides the controls for a single image", () => {
    render(<Gallery title="AidReady" slides={slides.slice(0, 1)} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

// FR-2.4 autoplay. The rules themselves are in autoplay.test.ts; these check
// the component reports each event and drives embla with them.
describe("Gallery autoplay", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    selected = 0;
    reduced = false;
    listeners.clear();
    scrollPrev.mockClear();
    scrollNext.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const tick = (ms = 5000) =>
    act(() => {
      vi.advanceTimersByTime(ms);
    });

  it("advances every 5 seconds and loops", () => {
    render(<Gallery title="AidReady" slides={slides} />);
    tick(4999);
    expect(scrollNext).not.toHaveBeenCalled();
    tick(1);
    expect(screen.getByText("2 of 3")).toBeTruthy();
    tick();
    tick();
    expect(screen.getByText("1 of 3")).toBeTruthy();
    expect(scrollNext).toHaveBeenCalledWith(false);
  });

  it("stops with Pause and starts again with Play", () => {
    render(<Gallery title="AidReady" slides={slides} />);
    fireEvent.click(screen.getByRole("button", { name: "Pause slideshow" }));
    tick(20_000);
    expect(scrollNext).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Play slideshow" }));
    tick();
    expect(scrollNext).toHaveBeenCalledOnce();
  });

  it("turns off its live announcements while it plays", () => {
    render(<Gallery title="AidReady" slides={slides} />);
    expect(screen.getByText("1 of 3").getAttribute("aria-live")).toBe("off");
    fireEvent.click(screen.getByRole("button", { name: "Pause slideshow" }));
    expect(screen.getByText("1 of 3").getAttribute("aria-live")).toBe("polite");
  });

  it("pauses while hovered and resumes after", () => {
    render(<Gallery title="AidReady" slides={slides} />);
    const region = screen.getByRole("region");
    fireEvent.pointerEnter(region, { pointerType: "mouse" });
    tick(20_000);
    expect(scrollNext).not.toHaveBeenCalled();
    fireEvent.pointerLeave(region, { pointerType: "mouse" });
    tick();
    expect(scrollNext).toHaveBeenCalledOnce();
  });

  it("pauses while keyboard focus is inside and resumes after", () => {
    render(<Gallery title="AidReady" slides={slides} />);
    const next = screen.getByRole("button", { name: "Next screenshot" });
    act(() => next.focus());
    tick(20_000);
    expect(scrollNext).not.toHaveBeenCalled();
    act(() => next.blur());
    tick();
    expect(scrollNext).toHaveBeenCalledOnce();
  });

  it("keeps playing while focus is on Pause/Play itself", () => {
    render(<Gallery title="AidReady" slides={slides} />);
    const toggle = screen.getByRole("button", { name: "Pause slideshow" });
    act(() => toggle.focus());
    tick();
    expect(scrollNext).toHaveBeenCalledOnce();
  });

  it.each([
    [
      "a touch",
      () =>
        fireEvent.pointerDown(screen.getByRole("region"), {
          pointerType: "touch",
        }),
    ],
    ["a swipe", () => act(() => emit("pointerDown"))],
    [
      "the next button",
      () =>
        fireEvent.click(
          screen.getByRole("button", { name: "Next screenshot" }),
        ),
    ],
    [
      "an arrow key",
      () => fireEvent.keyDown(screen.getByRole("region"), { key: "ArrowLeft" }),
    ],
  ])("stops after %s until Play", (_, act_) => {
    render(<Gallery title="AidReady" slides={slides} />);
    act_();
    scrollNext.mockClear();
    tick(20_000);
    expect(scrollNext).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Play slideshow" })).toBeTruthy();
  });

  it("pauses while the tab is hidden", () => {
    render(<Gallery title="AidReady" slides={slides} />);
    const state = vi.spyOn(document, "visibilityState", "get");
    state.mockReturnValue("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    tick(20_000);
    expect(scrollNext).not.toHaveBeenCalled();
    state.mockReturnValue("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    tick();
    expect(scrollNext).toHaveBeenCalledOnce();
    state.mockRestore();
  });

  it("pauses while off screen", () => {
    let report: (entries: { isIntersecting: boolean }[]) => void = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: typeof report) {
          report = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<Gallery title="AidReady" slides={slides} />);
    act(() => report([{ isIntersecting: false }]));
    tick(20_000);
    expect(scrollNext).not.toHaveBeenCalled();
    act(() => report([{ isIntersecting: true }]));
    tick();
    expect(scrollNext).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it("never starts under reduced motion, but Play starts it without animation", () => {
    reduced = true;
    render(<Gallery title="AidReady" slides={slides} />);
    tick(20_000);
    expect(scrollNext).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Play slideshow" }));
    tick();
    expect(scrollNext).toHaveBeenCalledWith(true);
  });

  // Regression (11 Dec 2026, found by the e2e test): the server renders full
  // motion, and React kept the server's "Pause slideshow" label when a
  // reduced-motion visitor hydrated the page.
  it("shows Play after hydrating server HTML for a reduced-motion visitor", async () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(
      <Gallery title="AidReady" slides={slides} />,
    );
    document.body.append(container);
    reduced = true;
    const root = await act(async () =>
      hydrateRoot(container, <Gallery title="AidReady" slides={slides} />),
    );
    expect(
      container.querySelector('[aria-label="Play slideshow"]'),
    ).not.toBeNull();
    tick(20_000);
    expect(scrollNext).not.toHaveBeenCalled();
    act(() => root.unmount());
    container.remove();
  });

  it("has no autoplay or Pause/Play for a single image", () => {
    render(<Gallery title="AidReady" slides={slides.slice(0, 1)} />);
    tick(20_000);
    expect(scrollNext).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /slideshow/ })).toBeNull();
  });
});
