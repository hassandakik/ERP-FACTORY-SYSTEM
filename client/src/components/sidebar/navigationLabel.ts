/**
 * Page names of the menus. The page registries keep English titles because searches, recent
 * pages and access rules compare them; only what the reader sees is translated here.
 */
import { shellCatalog, type ShellMessageKey } from "@/i18n/catalog/shell";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

/** Titles whose text the shells already had under another key. */
const SHARED_KEYS: readonly ShellMessageKey[] = [
  "shell.accountingToolbox",
  "shell.chat",
  "shell.conflicts",
  "shell.helpTraining",
  "shell.icLinks",
  "shell.icRequests",
  "shell.intelSettings",
  "shell.mySettings",
  "shell.reportBuilder",
  "shell.settings",
  "shell.spreadsheet",
  "shell.suppliers",
  "shell.tools",
];

const isMenuKey = (key: string): key is ShellMessageKey =>
  key.startsWith("shell.nav.") || (SHARED_KEYS as readonly string[]).includes(key);

// The English texts are the registry titles, so the catalog itself is the lookup table.
const LABEL_KEYS = new Map<string, ShellMessageKey>();
for (const [key, title] of Object.entries(shellCatalog.english)) {
  if (isMenuKey(key)) LABEL_KEYS.set(title, key);
}

/** Translates a menu title; a name not listed here (another workspace's page) is returned as it is. */
export function useNavigationLabel(): (title: string) => string {
  const { t } = useModuleTranslation(shellCatalog);
  return (title) => {
    const key = LABEL_KEYS.get(title);
    return key ? t(key) : title;
  };
}
