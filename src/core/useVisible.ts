/**
 * Visibility plumbing so off-screen tiles stop refreshing.
 *
 * The dock wraps every tile in `<VisibleProvider value={...}>`; `useService`, `useTopic`,
 * `useNow` and `useInterval` read it through `useIsVisible()` and pause when false.
 */
import { createContext, createElement, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";

const VisibleContext = createContext(true);

export function VisibleProvider({ value, children }: { value: boolean; children: ReactNode }) {
  const parent = useContext(VisibleContext);
  return createElement(VisibleContext.Provider, { value: parent && value }, children);
}

/** False while the surrounding tile is scrolled out, the dock is hidden or the page is hidden. */
export function useIsVisible(): boolean {
  const ctx = useContext(VisibleContext);
  const pageVisible = usePageVisible();
  return ctx && pageVisible;
}

const pageListeners = new Set<() => void>();
const pageVisible = () => typeof document === "undefined" || !document.hidden;

function visibilityChanged() {
  for (const listener of pageListeners) listener();
}

function subscribeVisibility(listener: () => void) {
  if (!pageListeners.size) document.addEventListener("visibilitychange", visibilityChanged);
  pageListeners.add(listener);
  return () => {
    pageListeners.delete(listener);
    if (!pageListeners.size) document.removeEventListener("visibilitychange", visibilityChanged);
  };
}

export function usePageVisible(): boolean {
  return useSyncExternalStore(subscribeVisibility, pageVisible, pageVisible);
}

/**
 * True while `ref` intersects `root` (default: viewport). Used by the dock and the picker.
 */
export function useInView<T extends Element>(root?: RefObject<Element | null>, margin = "0px"): [RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => setInView(entries.some((e) => e.isIntersecting)), {
      root: root?.current ?? null,
      rootMargin: margin,
    });
    io.observe(el);
    return () => io.disconnect();
  }, [root, margin]);
  return [ref, inView];
}

/** setInterval that pauses while not visible. */
export function useInterval(cb: () => void, ms: number | null): void {
  const visible = useIsVisible();
  const saved = useRef(cb);
  saved.current = cb;
  useEffect(() => {
    if (!visible || ms === null) return;
    const t = setInterval(() => saved.current(), ms);
    return () => clearInterval(t);
  }, [visible, ms]);
}

/** One timeout per cadence, regardless of how many widgets show the time. */
function createClock(step: number) {
  const listeners = new Set<(time: Date) => void>();
  let timer: ReturnType<typeof setTimeout>;
  function schedule() {
    timer = setTimeout(() => {
      const now = new Date();
      for (const listener of listeners) listener(now);
      if (listeners.size) schedule();
    }, step - Date.now() % step + 5);
  }
  return (listener: (time: Date) => void) => {
    if (!listeners.size) schedule();
    listeners.add(listener);
    listener(new Date());
    return () => {
      listeners.delete(listener);
      if (!listeners.size) clearTimeout(timer);
    };
  };
}

const clocks = { second: createClock(1000), minute: createClock(60_000) };

/** Hidden widgets and paused timers unsubscribe. Resume with the current wall time. */
export function useNow(granularity: keyof typeof clocks | null = "second"): Date {
  const visible = useIsVisible();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (visible && granularity) return clocks[granularity](setNow);
  }, [visible, granularity]);
  return now;
}
