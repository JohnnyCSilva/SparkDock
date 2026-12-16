/**
 * App/file icons from Rust (`apps.icon` -> PNG data URL, cached on disk there) with an
 * in-memory cache here, shared by every tile. Sources: a path, "aumid:<id>", "thumb:<path>",
 * or "sample:<key>" (built-in sample art, no backend call).
 */
import { useEffect, useState } from "react";
import { call } from "../../../core/backend";
import { sampleIcon } from "./sample";

const cache = new Map<string, string | null>();
const pending = new Map<string, Promise<string | null>>();

// Browsing every app and file preview should not retain every PNG for the
// lifetime of each monitor. Mounted icons keep their own reference, and Rust
// still has the disk cache. Bound both the payload and the negative entries.
const MAX_CHARS = 4 * 1024 * 1024;
const MAX_ENTRIES = 512;
let chars = 0;

function remember(key: string, url: string | null) {
  chars += url?.length ?? 0;
  cache.set(key, url);
  while (cache.size > MAX_ENTRIES || chars > MAX_CHARS) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    chars -= cache.get(oldest)?.length ?? 0;
    cache.delete(oldest);
  }
}

function cached(key: string) {
  const value = cache.get(key);
  if (value !== undefined) {
    cache.delete(key);
    cache.set(key, value);
  }
  return value;
}

/** Icon pixel sizes we ask Rust for (keeps the cache small). */
const BUCKETS = [32, 48, 64, 96, 128, 256];

export function iconBucket(cssPx: number): number {
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const want = cssPx * dpr;
  return BUCKETS.find((b) => b >= want) ?? 256;
}

export function loadIcon(source: string, size: number): Promise<string | null> {
  if (source.startsWith("sample:")) return Promise.resolve(sampleIcon(source));
  const key = `${size}|${source}`;
  const hit = cached(key);
  if (hit !== undefined) return Promise.resolve(hit);
  let p = pending.get(key);
  if (!p) {
    p = call<string | null>("apps", "icon", { source, size })
      .catch(() => null)
      .then((url) => {
        remember(key, url);
        pending.delete(key);
        return url;
      });
    pending.set(key, p);
  }
  return p;
}

/** The icon's data URL (undefined while loading, null when there is none). */
export function useIcon(source: string | undefined, cssPx: number): string | null | undefined {
  const size = iconBucket(cssPx);
  const key = source ? `${size}|${source}` : "";
  const [url, setUrl] = useState<string | null | undefined>(() =>
    !source ? null : source.startsWith("sample:") ? sampleIcon(source) : cache.get(key),
  );
  useEffect(() => {
    if (!source) {
      setUrl(null);
      return;
    }
    let live = true;
    const hit = cached(key);
    if (hit !== undefined) setUrl(hit);
    else void loadIcon(source, size).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [source, size, key]);
  return url;
}
