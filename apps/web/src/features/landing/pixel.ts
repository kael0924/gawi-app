// Pixel art for the landing page as SVG strings: the 7 by 7 icons and the "g" mark, built from the same shapes as
// GawiIcon and GawiMark. Strings, not components, because the landing markup is plain HTML (see markup.ts) and the
// Quick log demo swaps icons in from the browser.
import { type GawiIconName, ICONS } from "@/components/brand/gawi-icon";
import { MARK_SHAPE } from "@/components/brand/gawi-mark";

export const SHADES = ["#39d353", "#4ae168", "#26a641", "#4ae168", "#39d353", "#0e4429"];

export function pixelSvg(rows: readonly string[], size: number, greens = false): string {
  const w = rows[0]!.length;
  const c = size / (w + (w - 1) * 0.18);
  const h = (size * rows.length) / w;
  let r = "";
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch !== "X") return;
      const fill = greens ? SHADES[(x + y * w) % 6] : "currentColor";
      r += `<rect x="${(x * c * 1.18).toFixed(2)}" y="${(y * c * 1.18).toFixed(2)}" width="${c.toFixed(2)}" height="${c.toFixed(2)}" rx="${(c * 0.22).toFixed(2)}" fill="${fill}"/>`;
    });
  });
  return `<svg width="${size}" height="${h}" viewBox="0 0 ${size} ${h}" aria-hidden="true">${r}</svg>`;
}

export const icon = (name: GawiIconName, size: number) => pixelSvg(ICONS[name], size);
export const mark = (size: number) => pixelSvg(MARK_SHAPE, size, true);
