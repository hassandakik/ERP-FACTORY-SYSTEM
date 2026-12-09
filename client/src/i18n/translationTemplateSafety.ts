/**
 * Rules every dictionary-template compiler applies before an entry may match
 * on-screen text.
 *
 * Templates are built from source code such as "${qty} ${uom} of ${name}" and
 * compiled into patterns where each ${...} matches anything. When the fixed
 * text is tiny ("of", " (", "/", "Container ") the pattern matches unrelated
 * sentences and rewrites them ("point of sale" became "pointof ofsale" in
 * Arabic), or captures user data. Entries whose translation still contains
 * ${...} would show raw source code to the user.
 */

const ENGLISH_PLACEHOLDER = /\$\{[^}]*\}/g;
const WORD = /\p{L}{2,}/gu;

// Label punctuation that ties a word to its value ("Container: x", "Variant #3",
// "2 × Black", "start → today", "MSCU-42 - PO 118").
const LABEL_PUNCTUATION = /[:#×→—]|\s-\s/u;
// "${" not followed by an indexed placeholder: "${1}" is a literal "$" then {1}.
const SOURCE_CODE = /\$\{(?!\d+\})/;

/**
 * The template's fixed text must identify one message: at least two words and
 * ten letters, or a word tied to its value by label punctuation.
 */
export function isSpecificTranslationTemplate(englishTemplate: string): boolean {
  if (englishTemplate.includes("`")) return false; // truncated source fragment with a nested template
  const staticText = englishTemplate.replace(ENGLISH_PLACEHOLDER, " ");
  const words = staticText.match(WORD) ?? [];
  if (words.length >= 2 && words.join("").length >= 10) return true;
  // A fragment wholly inside brackets matches only that bracketed note:
  // "(${n} skipped)", "(${from} → ${to})".
  const enclosed = /^\(.*\)$/su.test(englishTemplate.trim());
  if (enclosed && (words.length >= 1 || staticText.includes("→"))) return true;
  return words.length >= 1 && LABEL_PUNCTUATION.test(staticText);
}

/** True when a translation still holds source code instead of text. */
export function hasLeakedTranslationSource(translations: readonly string[]): boolean {
  return translations.some((value) => SOURCE_CODE.test(value));
}

/** Whether an entry with English text `en` and its translations may be used at all. */
export function isUsableTranslationEntry(en: string, translations: readonly string[]): boolean {
  if (hasLeakedTranslationSource(translations)) return false;
  return !en.includes("${") || isSpecificTranslationTemplate(en);
}

const ARABIC_LETTER = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/u;

/**
 * An Arabic result that changes the text but holds no Arabic letter is a
 * machine-translation failure ("Batch:" -> "!", "Confirm & Create" ->
 * "Confirm &apos; Create"); showing the English source is better.
 */
export function isBrokenArabicTranslation(source: string, translated: string): boolean {
  return translated !== source && !ARABIC_LETTER.test(translated);
}
