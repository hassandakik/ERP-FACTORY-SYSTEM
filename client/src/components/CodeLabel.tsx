import { panelsCatalog } from "@/i18n/catalog/panels";
import { statusCodesCatalog, statusCodesText, type StatusCodesMessageKey } from "@/i18n/catalog/status-codes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { STATUS_MAP, type StatusKind } from "./statusKinds";

const isStatusKind = (key: string): key is StatusKind => Object.hasOwn(STATUS_MAP, key);
const isCatalogKey = (key: string): key is StatusCodesMessageKey => Object.hasOwn(statusCodesCatalog.english, key);

/** "NEEDS_REVIEW" and "needs_review" read "Needs review". */
const plainWords = (code: string) => {
  const words = code.replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * A stored code ("RESERVED_FOR_ORDER", "bank_fee") in the words of the interface language. A code without a
 * translation reads as plain words; add it to status-codes.*.json. In JSX use <CodeLabel>, which follows the language.
 */
export function codeLabel(code: string | null | undefined): string {
  if (!code) return "—";
  const key = code.toLowerCase().replace(/[\s-]/g, "_");
  if (isStatusKind(key)) return STATUS_MAP[key].label;
  const catalogKey = `status-codes.${key}`;
  return isCatalogKey(catalogKey) ? statusCodesText(catalogKey) : plainWords(code);
}

export function CodeLabel({ code }: { code: string | null | undefined }) {
  useModuleTranslation(panelsCatalog);
  useModuleTranslation(statusCodesCatalog);
  return codeLabel(code);
}

/** <CodeLabel> as a function, for a table cell. */
export const renderCode = (code: string | null | undefined) => <CodeLabel code={code} />;
