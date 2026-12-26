import type { Plugin } from "vite";

/**
 * Ships the translation lists without repeating the "en", "ar" and "fr" labels
 * around every phrase. The build writes each list as one flat row of texts and
 * the browser rebuilds the same entries when the list loads, so the source
 * files, the lookups and every phrase stay as they are.
 */

const TRANSLATION_DATA = /[\\/]client[\\/]src[\\/]i18n[\\/]data[\\/][^\\/]+\.json$/;

const REBUILD =
  "const rows = (t) => { const r = []; for (let i = 0; i < t.length; i += 3) r.push({ en: t[i], ar: t[i + 1], fr: t[i + 2] }); return r; };";

/** The flat texts of a list, or null when any entry holds more or less than the three texts. */
function flatTexts(list: unknown): string[] | null {
  if (!Array.isArray(list)) return null;
  const texts: string[] = [];
  for (const entry of list as unknown[]) {
    if (typeof entry !== "object" || entry === null || Object.keys(entry).length !== 3) return null;
    const { en, ar, fr } = entry as Record<string, unknown>;
    if (typeof en !== "string" || typeof ar !== "string" || typeof fr !== "string") return null;
    texts.push(en, ar, fr);
  }
  return texts;
}

/** The compact module for a translation file, or null when the file must stay as it is. */
export function compactTranslationModule(json: string): string | null {
  const data: unknown = JSON.parse(json);
  const single = flatTexts(data);
  if (single) return `${REBUILD}\nexport default rows(${JSON.stringify(single)});`;
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;

  const lists: string[] = [];
  for (const [name, list] of Object.entries(data)) {
    const texts = flatTexts(list);
    if (!texts) return null;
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
