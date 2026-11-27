// Extracted from ./cssColorMixRewrite.ts

import { clamp01, clampByte, lastTopLevelSlash, splitTopLevel } from "./cssColorMixRewriteText.ts";

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const NAMED_COLORS: Record<string, Rgba> = {
  transparent: { r: 0, g: 0, b: 0, a: 0 },
  black: { r: 0, g: 0, b: 0, a: 1 },
  white: { r: 255, g: 255, b: 255, a: 1 },
  red: { r: 255, g: 0, b: 0, a: 1 },
  green: { r: 0, g: 128, b: 0, a: 1 },
  blue: { r: 0, g: 0, b: 255, a: 1 },
  navy: { r: 0, g: 0, b: 128, a: 1 },
  orange: { r: 255, g: 165, b: 0, a: 1 },
  yellow: { r: 255, g: 255, b: 0, a: 1 },
  purple: { r: 128, g: 0, b: 128, a: 1 },
  gray: { r: 128, g: 128, b: 128, a: 1 },
  grey: { r: 128, g: 128, b: 128, a: 1 },
};

export function parseLiteralColor(value: string): Rgba | null {
  const trimmed = value.trim().toLowerCase();
  const named = NAMED_COLORS[trimmed];
  if (named) return { ...named };

  const hex = parseHex(trimmed);
  if (hex) return hex;

  const rgb = trimmed.match(/^rgba?\(\s*([\s\S]+)\s*\)$/);
  if (rgb) return parseRgbInner(rgb[1]);

  const hsl = trimmed.match(/^hsla?\(\s*([\s\S]+)\s*\)$/);
  if (hsl) return parseHslInner(hsl[1]);

  return null;
}

function parseHex(value: string): Rgba | null {
  const hex = value.match(/^#([0-9a-f]{3,8})$/i);
  if (!hex) return null;
  const raw = hex[1];
  if (raw.length === 3 || raw.length === 4) {
    const r = Number.parseInt(raw[0] + raw[0], 16);
    const g = Number.parseInt(raw[1] + raw[1], 16);
    const b = Number.parseInt(raw[2] + raw[2], 16);
    const a = raw.length === 4 ? Number.parseInt(raw[3] + raw[3], 16) / 255 : 1;
    return { r, g, b, a };
  }
  if (raw.length === 6 || raw.length === 8) {
    const r = Number.parseInt(raw.slice(0, 2), 16);
    const g = Number.parseInt(raw.slice(2, 4), 16);
    const b = Number.parseInt(raw.slice(4, 6), 16);
    const a = raw.length === 8 ? Number.parseInt(raw.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a };
  }
  return null;
}

function parseRgbInner(inner: string): Rgba | null {
  if (inner.includes("var(")) return null;
  const slash = lastTopLevelSlash(inner);
  const colorPart = slash >= 0 ? inner.slice(0, slash) : inner;
  const alphaPart = slash >= 0 ? inner.slice(slash + 1) : "";
  const channels = splitRgbChannels(colorPart);
  if (channels.length < 3) return null;
  const r = parseRgbChannel(channels[0], 255);
  const g = parseRgbChannel(channels[1], 255);
  const b = parseRgbChannel(channels[2], 255);
  if (r == null || g == null || b == null) return null;
  const a =
    slash >= 0
      ? parseAlpha(alphaPart)
      : channels.length > 3
        ? parseAlpha(channels[3])
        : 1;
  if (a == null) return null;
  return { r, g, b, a };
}

function parseHslInner(inner: string): Rgba | null {
  if (inner.includes("var(")) return null;
  const slash = lastTopLevelSlash(inner);
  const colorPart = slash >= 0 ? inner.slice(0, slash) : inner;
  const alphaPart = slash >= 0 ? inner.slice(slash + 1) : "";
  const channels = splitRgbChannels(colorPart);
  if (channels.length < 3) return null;
  const h = Number.parseFloat(channels[0]);
  const s = parsePercent(channels[1]);
  const l = parsePercent(channels[2]);
  if (![h, s, l].every(Number.isFinite)) return null;
  const a =
    slash >= 0
      ? parseAlpha(alphaPart)
      : channels.length > 3
        ? parseAlpha(channels[3])
        : 1;
  if (a == null) return null;
  const { r, g, b } = hslToRgb(h, s, l);
  return { r, g, b, a };
}

function splitRgbChannels(value: string): string[] {
  if (value.includes(",")) return splitTopLevel(value, ",").map((part) => part.trim()).filter(Boolean);
  return value.trim().split(/\s+/).filter(Boolean);
}

function parseRgbChannel(value: string, max: number): number | null {
  const trimmed = value.trim();
  if (trimmed.endsWith("%")) {
    const percent = Number.parseFloat(trimmed);
    if (!Number.isFinite(percent)) return null;
    return clampByte((percent / 100) * max);
  }
  const number = Number.parseFloat(trimmed);
  if (!Number.isFinite(number)) return null;
  return clampByte(number);
}

function parsePercent(value: string): number {
  return Number.parseFloat(value) / 100;
}

function parseAlpha(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return 1;
  if (trimmed.endsWith("%")) {
    const percent = Number.parseFloat(trimmed);
    return Number.isFinite(percent) ? clamp01(percent / 100) : null;
  }
  const number = Number.parseFloat(trimmed);
  return Number.isFinite(number) ? clamp01(number) : null;
}

export function mixSrgb(first: Rgba, percent1: number, second: Rgba, percent2: number): Rgba {
  const total = percent1 + percent2;
  const weight1 = total === 0 ? 0.5 : percent1 / total;
  const weight2 = 1 - weight1;
  return {
    r: clampByte(first.r * weight1 + second.r * weight2),
    g: clampByte(first.g * weight1 + second.g * weight2),
    b: clampByte(first.b * weight1 + second.b * weight2),
    a: clamp01(first.a * weight1 + second.a * weight2),
  };
}

function hslToRgb(h: number, s: number, l: number): Pick<Rgba, "r" | "g" | "b"> {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return {
    r: clampByte((r + m) * 255),
    g: clampByte((g + m) * 255),
    b: clampByte((b + m) * 255),
  };
}

export function formatRgba(color: Rgba): string {
  const alpha = Math.round(color.a * 1000) / 1000;
  if (alpha <= 0) return "transparent";
  if (alpha >= 1) return `rgb(${color.r}, ${color.g}, ${color.b})`;
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${formatAlpha(alpha)})`;
}

export function formatAlpha(alpha: number): string {
  const rounded = Math.round(clamp01(alpha) * 1000) / 1000;
  if (rounded === 0) return "0";
  if (rounded === 1) return "1";
  return String(rounded);
}
