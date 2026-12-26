import type { Plugin } from "vite";

/**
 * Ships the translation lists without repeating the "en", "ar" and "fr" labels
 * around every phrase. The build writes each list as one text with a phrase per
 * line and the browser rebuilds the same entries when the list loads, so the source
 * files, the lookups and every phrase stay as they are.
 */

const TRANSLATION_DATA = /[\\/]client[\\/]src[\\/]i18n[\\/]data[\\/][^\\/]+\.json$/;

const REBUILD =
  "const rows = (s) => { const t = s.split('\\n'), r = []; for (let i = 0; i < t.length; i += 3) r.push({ en: t[i], ar: t[i + 1], fr: t[i + 2] }); return r; };";

const LANGUAGES = ["en", "ar", "fr"] as const;

/** The three texts of an entry, or null when it holds anything else or a text of several lines. */
function entryTexts(entry: unknown): string[] | null {
  if (typeof entry !== "object" || entry === null || Object.keys(entry).length !== LANGUAGES.length) return null;
  const texts = LANGUAGES.map((language) => (entry as Record<string, unknown>)[language]);
  return texts.every((text): text is string => typeof text === "string" && !text.includes("\n")) ? texts : null;
}

/** A list as one text per line, or null when any entry is not exactly three one-line texts. */
function textLines(list: unknown): string | null {
  if (!Array.isArray(list) || list.length === 0) return null;
  const entries = list.map(entryTexts);
  return entries.includes(null) ? null : entries.flat().join("\n");
}

/** The compact module for a translation file, or null when the file must stay as it is. */
export function compactTranslationModule(json: string): string | null {
  const data: unknown = JSON.parse(json);
  const single = textLines(data);
  if (single !== null) return `${REBUILD}\nexport default rows(${JSON.stringify(single)});`;
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;

  const lists: string[] = [];
  for (const [name, list] of Object.entries(data)) {
    const texts = textLines(list);
    if (texts === null) return null;
    lists.push(`${JSON.stringify(name)}: rows(${JSON.stringify(texts)})`);
  }
  return `${REBUILD}\nexport default { ${lists.join(", ")} };`;
}

export function compactTranslationsPlugin(): Plugin {
  return {
    name: "erp-compact-translations",
    apply: "build",
    // After Vite's own JSON step, which would otherwise try to read the result as JSON.
    enforce: "post",
    async transform(_code, id) {
      if (!TRANSLATION_DATA.test(id)) return null;
      const code = compactTranslationModule(await this.fs.readFile(id, { encoding: "utf8" }));
      return code === null ? null : { code, map: null };
    },
  };
}
