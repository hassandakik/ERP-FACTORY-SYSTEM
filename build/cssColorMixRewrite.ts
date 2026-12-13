/**
 * Build-time `color-mix()` resolver.
 *
 * html2canvas cannot parse `color-mix()`, `oklch()`, or similar CSS Color 4
 * functions. The previous capture path detected those functions and then walked
 * every element with `getComputedStyle` to rewrite colors to `rgb()` — the
 * dominant cost of a remote-support frame on a large ERP page.
 *
 * Resolving `color-mix()` while CSS is bundled means the live stylesheet never
 * contains the function, so capture can skip that walk entirely.
 */

import { formatAlpha, formatRgba, mixSrgb, parseLiteralColor } from "./cssColorMixRewriteColors.ts";
import { clamp01, findMatchingParen, isBalanced, lastTopLevelSlash, splitTopLevel } from "./cssColorMixRewriteText.ts";

interface ColorStop {
  color: string;
  percent: number | null;
}

export function rewriteCssColorMix(css: string): string {
  let output = css;
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const next = rewriteInnermostColorMix(output);
    if (next === output) break;
    output = next;
  }
  return output;
}

function rewriteInnermostColorMix(css: string): string {
  const match = lastColorMixCall(css);
  if (!match) return css;

  const close = findMatchingParen(css, match.open);
  if (close < 0) {
    return `${css.slice(0, match.start)}transparent${css.slice(match.open)}`;
  }

  const inner = css.slice(match.open + 1, close);
  const rewritten = resolveColorMixInner(inner);
  return `${css.slice(0, match.start)}${rewritten}${css.slice(close + 1)}`;
}

function lastColorMixCall(css: string): { start: number; open: number } | null {
  const pattern = /color-mix\s*\(/gi;
  let matched: RegExpExecArray | null = null;
  let current: RegExpExecArray | null;
  while ((current = pattern.exec(css)) !== null) matched = current;
  if (!matched) return null;
  return { start: matched.index, open: matched.index + matched[0].length - 1 };
}

function resolveColorMixInner(inner: string): string {
  const args = splitTopLevel(inner, ",").map((part) => part.trim());
  if (args.length !== 3 || !/^in\s+/i.test(args[0] ?? "")) {
    return fallbackColor(inner);
  }

  const stop1 = parseColorStop(args[1] ?? "");
  const stop2 = parseColorStop(args[2] ?? "");
  if (!stop1 || !stop2) return fallbackColor(inner);

  const [percent1, percent2] = normalizePercents(stop1.percent, stop2.percent);

  if (isTransparent(stop1.color)) return withAlpha(stop2.color, percent2);
  if (isTransparent(stop2.color)) return withAlpha(stop1.color, percent1);

  const literal1 = parseLiteralColor(stop1.color);
  const literal2 = parseLiteralColor(stop2.color);
  if (literal1 && literal2) {
    return formatRgba(mixSrgb(literal1, percent1, literal2, percent2));
  }

  return percent1 >= percent2 ? stop1.color : stop2.color;
}

function normalizePercents(percent1: number | null, percent2: number | null): [number, number] {
  if (percent1 == null && percent2 == null) return [50, 50];
  if (percent1 == null) return [100 - (percent2 ?? 50), percent2 ?? 50];
  if (percent2 == null) return [percent1, 100 - percent1];
  return [percent1, percent2];
}

function parseColorStop(raw: string): ColorStop | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const trailing = trimmed.match(/^(.*?)(-?[\d.]+)%$/);
  if (trailing) {
    const color = trailing[1].trim();
    if (color && isBalanced(color)) {
      return { color, percent: Number(trailing[2]) };
    }
  }

  const leading = trimmed.match(/^(-?[\d.]+)%\s+(.+)$/);
  if (leading) return { color: leading[2].trim(), percent: Number(leading[1]) };

  return { color: trimmed, percent: null };
}

function withAlpha(color: string, percent: number): string {
  const alpha = clamp01(percent / 100);
  const trimmed = color.trim();
  const literal = parseLiteralColor(trimmed);
  if (literal) return formatRgba({ ...literal, a: literal.a * alpha });

  const hsl = trimmed.match(/^hsl\(\s*([\s\S]+)\s*\)$/i);
  if (hsl) return applySlashAlpha("hsl", hsl[1], alpha);

  const hsla = trimmed.match(/^hsla\(\s*([\s\S]+)\s*\)$/i);
  if (hsla) return applySlashAlpha("hsl", hsla[1], alpha);

  const rgb = trimmed.match(/^rgba?\(\s*([\s\S]+)\s*\)$/i);
  if (rgb) return applySlashAlpha("rgb", rgb[1], alpha);

  // A bare `var(--x)` (or any other colour whose value is unknown at build time) cannot take a slash
  // alpha. Returning it unchanged painted the full-opacity colour where the source asked for a faint
  // tint (Daybook KPI icon tiles came out solid, hiding their icons). Relative colour syntax keeps
  // the requested opacity; html2canvas cannot parse it, so app stylesheets avoid this shape (write
  // `hsl(var(--x-channels))` or `rgb(var(--x-channels))` instead) and a test keeps them free of it.
  if (alpha >= 1) return trimmed;
  return `rgb(from ${trimmed} r g b / ${formatAlpha(alpha)})`;
}

function applySlashAlpha(fn: "hsl" | "rgb", inner: string, alpha: number): string {
  const slash = lastTopLevelSlash(inner);
  if (slash >= 0) {
    const base = inner.slice(0, slash).trim();
    const existing = Number(inner.slice(slash + 1).trim());
    const next = Number.isFinite(existing) ? existing * alpha : alpha;
    return `${fn}(${base} / ${formatAlpha(next)})`;
  }
  return `${fn}(${inner.trim()} / ${formatAlpha(alpha)})`;
}

function isTransparent(color: string): boolean {
  const literal = parseLiteralColor(color);
  if (literal) return literal.a <= 0;
  return color.trim().toLowerCase() === "transparent";
}

function fallbackColor(inner: string): string {
  const args = splitTopLevel(inner, ",").map((part) => part.trim());
  for (const arg of args.slice(1)) {
    const stop = parseColorStop(arg);
    if (stop?.color && !isTransparent(stop.color)) return stop.color;
  }
  return "transparent";
}
