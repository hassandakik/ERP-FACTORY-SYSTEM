/** The page's language, for messages raised outside React. */
export function pageLanguage(): "en" | "ar" | "fr" {
  const lang = typeof document !== "undefined" ? document.documentElement.lang.slice(0, 2) : "en";
  return lang === "ar" || lang === "fr" ? lang : "en";
}
