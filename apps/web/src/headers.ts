import { useEffect, useState, type CSSProperties } from "react";

type Header = { url: string; focusX: number; focusY: number };

/** Inline style that sets a header's background image and the point kept in view when it's cropped. */
export function heroStyle(header: Header | null | undefined): CSSProperties | undefined {
  if (!header) return undefined;
  return {
    "--hero-img": `url("${encodeURI(header.url)}")`,
    "--hero-pos": `${header.focusX}% ${header.focusY}%`,
  } as CSSProperties;
}

/** Pictures that failed to load this visit, so nothing keeps showing a blank hero for them. */
const failed = new Set<string>();

/**
 * The header, or null once its picture has failed to load (a deleted upload, an outage), so the
 * caller can fall back to another picture instead of an empty dark box.
 */
export function useLoadedHeader<T extends Header>(header: T | null | undefined): T | null | undefined {
  const [, rerender] = useState(0);
  const url = header?.url;
  useEffect(() => {
    if (!url || failed.has(url)) return;
    let live = true;
    const img = new Image();
    img.onerror = () => {
      failed.add(url);
      if (live) rerender((n) => n + 1);
    };
    img.src = url;
    return () => {
      live = false;
    };
  }, [url]);
  return header && failed.has(header.url) ? null : header;
}
