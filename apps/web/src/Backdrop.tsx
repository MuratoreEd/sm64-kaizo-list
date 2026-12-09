import type { BackgroundSlide } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { heroStyle } from "./headers";
import { useMediaQuery } from "./rail";

const SHOW_MS = 12_000;
const NONE: BackgroundSlide[] = [];

/**
 * The background slideshow: the levels' header pictures fading one into the next behind the whole
 * site, in a shuffled order. Only the current and next pictures are loaded. With reduced motion it
 * stays on one picture.
 */
export function Backdrop({ onShow }: { onShow: (slide: BackgroundSlide | null) => void }) {
  // On phones the content covers the whole screen, so the pictures would download unseen.
  const roomy = useMediaQuery("(min-width: 900px)");
  const query = useQuery({ queryKey: ["backgrounds"], queryFn: api.backgrounds, staleTime: 10 * 60_000, enabled: roomy });
  // Shuffled once per load, so neighbouring levels of one hack don't always follow each other.
  const slides = useMemo(() => (roomy && query.data ? shuffle(query.data) : NONE), [roomy, query.data]);
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState<Set<number>>(() => new Set());
  const [previous, setPrevious] = useState<number | null>(null);
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;

  const current = slides.length ? index % slides.length : 0;
  const next = slides.length ? (current + 1) % slides.length : 0;

  // Load a picture before fading to it, so it never fades in half-drawn.
  useEffect(() => {
    for (const i of [current, next]) {
      const s = slides[i];
      if (!s || loaded.has(s.id)) continue;
      const img = new Image();
      img.onload = () => setLoaded((l) => new Set(l).add(s.id));
      img.src = s.image.url;
    }
  }, [slides, current, next, loaded]);

  // Advance every SHOW_MS, skipping a turn while the tab is hidden or the next picture is still loading.
  useEffect(() => {
    if (still || slides.length < 2) return;
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setIndex((i) => {
        const from = i % slides.length;
        const to = (from + 1) % slides.length;
        if (!loadedRef.current.has(slides[to]!.id)) return i;
        setPrevious(from);
        return to;
      });
    }, SHOW_MS);
    return () => clearInterval(t);
  }, [still, slides]);

  const shown = slides[current] ?? null;
  useEffect(() => onShow(shown), [shown, onShow]);

  if (!slides.length) return null;
  return (
    <div className="backdrop" aria-hidden>
      {/* The new picture fades in over the old one, which stays put underneath until it's covered. */}
      {slides.map((s, i) => {
        const state = i === current && loaded.has(s.id) ? " on" : i === previous && i !== current ? " was" : "";
        return i === current || i === next || i === previous ? <div key={s.id} className={`backdrop-slide${state}`} style={heroStyle(s.image)} /> : null;
      })}
    </div>
  );
}

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
