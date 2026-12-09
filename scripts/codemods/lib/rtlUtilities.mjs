/**
 * Physical -> logical Tailwind utilities (system audit 2026-12-09 item 3.3).
 * Shared by the codemod (scripts/codemods/rtl-logical-utilities.mjs) and the
 * ratchet (scripts/audit-rtl-physical-utilities.mjs).
 *
 * Tailwind v4 maps ms/me, ps/pe, start/end, text-start/end, border-s/e,
 * rounded-s/e/ss/se/es/ee and float-start/end to logical CSS properties, so
 * they follow `dir` (Arabic is right to left). space-x/divide-x are already
 * logical in v4 and are not touched.
 */

// Tailwind spacing/inset values only, so custom classes such as "left-panel" are never renamed.
const VALUE = String.raw`(\d+(?:\.\d+)?|\d+\/\d+|px|full|auto|\[.+\]|\(.+\))`;

const RULES = [
  [new RegExp(`^(-?)m([lr])-${VALUE}$`), (m) => `${m[1]}m${m[2] === "l" ? "s" : "e"}-${m[3]}`, "margin"],
  [new RegExp(`^p([lr])-${VALUE}$`), (m) => `p${m[1] === "l" ? "s" : "e"}-${m[2]}`, "padding"],
  [new RegExp(`^(-?)(left|right)-${VALUE}$`), (m) => `${m[1]}${m[2] === "left" ? "start" : "end"}-${m[3]}`, "inset"],
  [/^text-(left|right)$/, (m) => `text-${m[1] === "left" ? "start" : "end"}`, "text-align"],
  [/^border-([lr])(-.+)?$/, (m) => `border-${m[1] === "l" ? "s" : "e"}${m[2] ?? ""}`, "border"],
  [
    /^rounded-(l|r|tl|tr|bl|br)(-.+)?$/,
    (m) => `rounded-${{ l: "s", r: "e", tl: "ss", tr: "se", bl: "es", br: "ee" }[m[1]]}${m[2] ?? ""}`,
    "radius",
  ],
  [/^float-(left|right)$/, (m) => `float-${m[1] === "left" ? "start" : "end"}`, "float"],
];

/** A string that reads as a list of utility classes (no prose, no paths). */
const CLASS_TOKEN = /^[!a-z0-9\-[\]&_:/.%#()=,'>*+@~^$]+!?$/;

export function looksLikeClassList(value) {
  const tokens = value.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  return tokens.every((token) => CLASS_TOKEN.test(token) && !/^[./]/.test(token) && !token.includes("//"));
}

/** Split `md:hover:!ml-2` into its variant prefix and the utility. */
function splitToken(token) {
  let depth = 0;
  let cut = -1;
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    if (ch === "[" || ch === "(") depth++;
    else if (ch === "]" || ch === ")") depth--;
    else if (ch === ":" && depth === 0) cut = i;
  }
  const prefix = token.slice(0, cut + 1);
  let utility = token.slice(cut + 1);
  let important = "";
  if (utility.startsWith("!")) {
    important = "!";
    utility = utility.slice(1);
  }
  let trailing = "";
  if (utility.endsWith("!")) {
    trailing = "!";
    utility = utility.slice(0, -1);
  }
  return { prefix, important, utility, trailing };
}

/** The logical replacement for one physical token, or null. */
export function logicalToken(token) {
  const { prefix, important, utility, trailing } = splitToken(token);
  if (/(^|:)(rtl|ltr)(:|$)/.test(prefix)) return null;
  for (const [pattern, replace] of RULES) {
    const match = utility.match(pattern);
    if (match) return `${prefix}${important}${replace(match)}${trailing}`;
  }
  return null;
}

/**
 * Convert one class string. Strings that already hand-tune direction (rtl:/ltr:
 * variants) and the centring idiom `left-1/2 -translate-x-1/2` are left as
 * they are; a logical inset there would move the element the wrong way.
 */
export function convertClassList(value) {
  if (!looksLikeClassList(value)) return { value, changed: 0 };
  if (/(^|\s|:)(rtl|ltr):/.test(value)) return { value, changed: 0 };
  const centring = /(^|\s|:)-?translate-x-/.test(value);
  let changed = 0;
  const out = value.replace(/\S+/g, (token) => {
    if (centring && /(^|:)-?(left|right)-/.test(token)) return token;
    const next = logicalToken(token);
    if (!next) return token;
    changed += 1;
    return next;
  });
  return { value: out, changed };
}

/** Count physical tokens in a class string (for the ratchet). */
export function countPhysicalTokens(value) {
  if (!looksLikeClassList(value)) return 0;
  return value
    .trim()
    .split(/\s+/)
    .filter((token) => {
      const { prefix, utility } = splitToken(token);
      return !/(^|:)(rtl|ltr)(:|$)/.test(prefix) && RULES.some(([pattern]) => pattern.test(utility));
    }).length;
}
