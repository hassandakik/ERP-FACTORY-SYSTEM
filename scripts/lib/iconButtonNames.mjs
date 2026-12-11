/**
 * Finds icon-only buttons that have no accessible name.
 *
 * A `<Button>` / `<button>` is icon-only when it has `size="icon…"`, or when its
 * children are nothing but self-closing components (an icon) with no text. It
 * has an accessible name when the opening tag carries `aria-label`,
 * `aria-labelledby` or `title`, or a child carries an `aria-label` or the
 * `sr-only` class. A tag that spreads props (`{...labelled("Delete", id)}`) is
 * not counted: the name usually comes from the spread, which a text scan cannot
 * see.
 * Screen readers announce an unnamed icon button as just "button".
 *
 * Used by scripts/audit-ui-unification-ratchet.mjs (check icon-button-name).
 */

/** Opening tags, scanned brace- and quote-aware so `=>` inside props is not a tag end. */
function* openingTags(source) {
  const pattern = /<(Button|button)(?=[\s>/])/g;
  let match;
  while ((match = pattern.exec(source))) {
    let index = match.index + match[0].length;
    let depth = 0;
    let quote = null;
    for (; index < source.length && index < match.index + 6000; index += 1) {
      const char = source[index];
      if (quote) {
        if (char === quote && source[index - 1] !== "\\") quote = null;
        continue;
      }
      if (depth === 0 && (char === '"' || char === "'")) {
        quote = char;
        continue;
      }
      if (char === "{") depth += 1;
      else if (char === "}") depth -= 1;
      else if (char === ">" && depth === 0 && source[index - 1] !== "=") break;
    }
    yield {
      text: source.slice(match.index, index + 1),
      start: match.index,
      end: index + 1,
      selfClosing: source[index - 1] === "/",
    };
  }
}

/** Returns the 1-based line of every icon-only button without an accessible name. */
export function findUnnamedIconButtons(source) {
  if (!/<(Button|button)\b/.test(source)) return [];
  const lines = [];
  for (const tag of openingTags(source)) {
    const after = source.slice(tag.end, tag.end + 400);
    const close = after.search(/<\/(Button|button)>/);
    const inner = tag.selfClosing || close < 0 ? "" : after.slice(0, close);
    const innerText = inner
      .replace(/<[A-Z][\w.]*[^>]*\/>/g, "")
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
      .trim();
    // A keyed translation component (<RetailMessage k=... />, <PosMessage .../>) renders text.
    const rendersMessage = /<[A-Z]\w*Message\b/.test(inner);
    const iconOnly =
      /\bsize="icon/.test(tag.text) ||
      (!rendersMessage &&
      (!tag.selfClosing && close >= 0 && /<[A-Z]\w+[^>]*\/>/.test(inner) && innerText === ""));
    if (!iconOnly) continue;
    const named =
      /aria-label|aria-labelledby|\btitle=|\{\s*\.\.\./.test(tag.text) || /sr-only|aria-label/.test(inner);
    if (!named) lines.push(source.slice(0, tag.start).split("\n").length);
  }
  return lines;
}
