"use client";

import useEmblaCarousel from "embla-carousel-react";
import Image from "next/image";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { useReducedMotionPreference } from "@/components/motion/motion-preference";
import {
  AUTOPLAY_INTERVAL_MS,
  isPlaying,
  shouldAutoplay,
  type AutoplayChoice,
} from "@/lib/motion/autoplay";

export type GallerySlide = {
  src: string;
  alt: string;
  caption: string | null;
  width: number;
  height: number;
};

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={direction === "left" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
    </svg>
  );
}

function PlayPauseIcon({ playing }: { playing: boolean }) {
  return (
    <svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
      {playing ? (
        <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
      ) : (
        <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
      )}
    </svg>
  );
}

// Whether a focus event came from the keyboard. A mouse click focuses a
// button too, and that should not hold the slideshow.
function isKeyboardFocus(target: Element): boolean {
  try {
    return target.matches(":focus-visible");
  } catch {
    return true;
  }
}

// Case-study slideshow (FR-2.4): swipe on phones, arrow keys and buttons on
// desktop, a caption and required alt text per image. With two or more images
// it advances every 5 seconds and loops, with a Pause/Play button (WCAG
// 2.2.2); the rules are in src/lib/motion/autoplay.ts. Under reduced motion
// autoplay starts off and slides change without the scroll animation.
// False while hydrating, true after. The server cannot know the motion
// preference, and React 19 keeps the server's attributes when they differ at
// hydration, so a reduced-motion visitor kept the "Pause slideshow" label.
const subscribeNever = () => () => {};
function useHydrated(): boolean {
  return useSyncExternalStore(subscribeNever, () => true, () => false);
}

export function Gallery({ title, slides }: { title: string; slides: readonly GallerySlide[] }) {
  const hydrated = useHydrated();
  const reduced = useReducedMotionPreference() && hydrated;
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: slides.length > 1 });
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<AutoplayChoice>("auto");
  const [hovered, setHovered] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);
  const sectionRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  const playing = isPlaying(choice, reduced);
  const running = shouldAutoplay({
    slideCount: slides.length,
    choice,
    reducedMotion: reduced,
    hovered,
    keyboardFocus,
    onScreen,
    pageVisible,
  });

  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => setIndex(emblaApi.selectedScrollSnap());
    // A swipe or drag stops autoplay until Play.
    const onPointerDown = () => setChoice("paused");
    emblaApi.on("select", onSelect);
    emblaApi.on("pointerDown", onPointerDown);
    return () => {
      emblaApi.off("select", onSelect);
      emblaApi.off("pointerDown", onPointerDown);
    };
  }, [emblaApi]);

  // One timeout per slide, so a manual move starts the 5 seconds again.
  useEffect(() => {
    if (!running || !emblaApi) return;
    const timer = window.setTimeout(
      () => emblaApi.scrollNext(reduced),
      AUTOPLAY_INTERVAL_MS,
    );
    return () => window.clearTimeout(timer);
  }, [running, emblaApi, reduced, index]);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || slides.length < 2) return;
    const onVisibility = () => setPageVisible(document.visibilityState !== "hidden");
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(([entry]) => setOnScreen(entry?.isIntersecting ?? true));
      observer.observe(section);
    }
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
    };
  }, [slides.length]);

  const previous = useCallback(() => {
    setChoice("paused");
    emblaApi?.scrollPrev(reduced);
  }, [emblaApi, reduced]);
  const next = useCallback(() => {
    setChoice("paused");
    emblaApi?.scrollNext(reduced);
  }, [emblaApi, reduced]);

  function onPointerEnter(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === "mouse") setHovered(true);
  }
  function onPointerLeave(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === "mouse") setHovered(false);
  }
  // Touch anywhere in the gallery stops autoplay until Play, except a tap
  // on Pause/Play itself, which sets its own choice.
  function onPointerDown(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === "mouse") return;
    if (toggleRef.current?.contains(event.target as Node)) return;
    setChoice("paused");
  }
  function onFocus(event: FocusEvent<HTMLElement>) {
    // Focus on Pause/Play does not hold the slideshow, or Play from the
    // keyboard would seem to do nothing.
    const onToggle = event.target === toggleRef.current;
    setKeyboardFocus(!onToggle && isKeyboardFocus(event.target));
  }
  function onBlur(event: FocusEvent<HTMLElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setKeyboardFocus(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      previous();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      next();
    }
  }

  const current = slides[index] ?? slides[0];

  return (
    <section
      ref={sectionRef}
      aria-roledescription="carousel"
      aria-label={`${title} screenshots`}
      className="mt-8 flex flex-col gap-3"
      onKeyDown={onKeyDown}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onPointerDown={onPointerDown}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <div ref={emblaRef} className="overflow-hidden rounded-[16px]" tabIndex={0}
        aria-label="Screenshots; use the left and right arrow keys to move between them">
        <div className="flex touch-pan-y">
          {slides.map((slide, slideIndex) => (
            <figure
              key={slide.src}
              role="group"
              aria-roledescription="slide"
              aria-label={`${slideIndex + 1} of ${slides.length}`}
              className="min-w-0 shrink-0 grow-0 basis-full"
            >
              <Image
                src={slide.src}
                alt={slide.alt}
                width={slide.width}
                height={slide.height}
                sizes="(min-width: 1024px) 720px, 100vw"
                className="h-60 w-full rounded-[16px] bg-surface object-contain lg:h-[420px]"
              />
            </figure>
          ))}
        </div>
      </div>
      {current?.caption ? (
        <p className="text-[15px] leading-[1.45]" aria-live={running ? "off" : "polite"}>
          {current.caption}
        </p>
      ) : null}
      {slides.length > 1 ? (
        <div className="flex items-center justify-between">
          <button type="button" onClick={previous} aria-label="Previous screenshot"
            className="mi-btn flex size-11 items-center justify-center rounded-[12px] border border-line">
            <Chevron direction="left" />
          </button>
          <div className="flex items-center gap-3">
            {/* Announced on manual moves only: a slide every 5 seconds would
                talk over the page (WAI carousel pattern). */}
            <span className="text-[15px] text-muted" aria-live={running ? "off" : "polite"}>
              {index + 1} of {slides.length}
            </span>
            <button ref={toggleRef} type="button"
              onClick={() => setChoice(playing ? "paused" : "playing")}
              aria-label={playing ? "Pause slideshow" : "Play slideshow"}
              className="mi-btn flex size-11 items-center justify-center rounded-[12px] border border-line">
              <PlayPauseIcon playing={playing} />
            </button>
          </div>
          <button type="button" onClick={next} aria-label="Next screenshot"
            className="mi-btn flex size-11 items-center justify-center rounded-[12px] border border-line">
            <Chevron direction="right" />
          </button>
        </div>
      ) : null}
    </section>
  );
}
