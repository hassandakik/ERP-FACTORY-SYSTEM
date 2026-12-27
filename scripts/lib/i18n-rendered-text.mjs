/** Decides which texts read from a rendered screen are untranslated interface copy. */

const ARABIC = /[؀-ۿ]/;
/** Codes, units, file types and identifiers: no lower-case word of three letters. */
const HAS_WORD = /(^|[^A-Za-z0-9_/.@-])[A-Z]?[a-z]{2,}(?![A-Za-z0-9_@]|\.[a-z]|-\d)/;

function isBusinessData(text, data) {
  if (data.has(text)) return true;
  // Composite cells ("ACC-1 · Main cash"): every worded part came from the server.
  const parts = text.split(/\s*[·•|:()[\],–—]\s*|\s+-\s+/).filter((part) => HAS_WORD.test(part));
  return parts.length > 0 && parts.every((part) => data.has(part.trim()));
}

export function untranslatedTexts({ texts, language, data, english, validFrench }) {
  return texts.filter((text) => {
    if (!HAS_WORD.test(text) || isBusinessData(text, data)) return false;
    if (language === "ar") return !ARABIC.test(text);
    return english.has(text) && !validFrench.has(text);
  });
}
