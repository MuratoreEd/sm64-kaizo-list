import type { CSSProperties } from "react";

/** Inline style that sets a header's background image and the point kept in view when it's cropped. */
export function heroStyle(header: { url: string; focusX: number; focusY: number } | null | undefined): CSSProperties | undefined {
  if (!header) return undefined;
  return {
    "--hero-img": `url("${encodeURI(header.url)}")`,
    "--hero-pos": `${header.focusX}% ${header.focusY}%`,
  } as CSSProperties;
}
