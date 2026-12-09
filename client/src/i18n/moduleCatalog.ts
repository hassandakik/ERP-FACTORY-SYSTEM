/**
 * Per-module keyed translation catalogs.
 *
 * Each module (retail, pos, payroll, ...) owns `catalog/<module>.en.json`
 * (bundled with the module's own code) plus lazily loaded `<module>.ar.json`
 * and `<module>.fr.json`. Components call
 *
 *   const { t } = useModuleTranslation(retailCatalog);
 *   t("retail.saleSaved", { number: sale.number });
 *
 * A key missing from ar/fr shows the English text; until every module is
 * migrated the DOM translator (components/ApplicationInterfaceTranslator)
 * still gets a chance to translate that English text, exactly as before.
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { formatMessage, type MessageParams, type PluralBaseKey } from "@shared/i18n/messageFormat";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";

type NonEnglishLanguage = Exclude<ApplicationLanguage, "en">;
type PartialCatalog = Readonly<Record<string, string>>;
type CatalogLoader = () => Promise<{ default: PartialCatalog }>;

export interface ModuleCatalog<K extends string> {
  readonly name: string;
  readonly english: Readonly<Record<K, string>>;
  lookup(key: string, language: ApplicationLanguage): string | undefined;
  isLoaded(language: ApplicationLanguage): boolean;
  load(language: ApplicationLanguage): Promise<void>;
  subscribe(listener: () => void): () => void;
  version(): number;
}

export type ModuleMessageKey<K extends string> = K | PluralBaseKey<K>;

export function defineModuleCatalog<E extends Readonly<Record<string, string>>>(
  name: string,
  english: E,
  loaders: Record<NonEnglishLanguage, CatalogLoader>
): ModuleCatalog<Extract<keyof E, string>> {
  const loaded: Partial<Record<NonEnglishLanguage, PartialCatalog>> = {};
  const pending: Partial<Record<NonEnglishLanguage, Promise<void>>> = {};
  const listeners = new Set<() => void>();
  let currentVersion = 0;

  return {
    name,
    english,
    lookup(key, language) {
      const catalog: PartialCatalog | undefined = language === "en" ? english : loaded[language];
      return catalog?.[key];
    },
    isLoaded(language) {
      return language === "en" || Boolean(loaded[language]);
    },
    load(language) {
      if (language === "en" || loaded[language]) return Promise.resolve();
      const existing = pending[language];
      if (existing) return existing;
      const promise = loaders[language]()
        .then((module) => {
          loaded[language] = module.default;
          currentVersion += 1;
          listeners.forEach((listener) => listener());
        })
        .finally(() => {
          delete pending[language];
        });
      pending[language] = promise;
      return promise;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version() {
      return currentVersion;
    },
  };
}

/** Translate outside React (toasts raised from plain functions, export builders). */
export function translateModuleText<K extends string>(
  catalog: ModuleCatalog<K>,
  key: ModuleMessageKey<K>,
  language: ApplicationLanguage,
  params?: MessageParams
): string {
  if (!catalog.isLoaded(language)) void catalog.load(language).catch(() => undefined);
  return formatMessage(catalog.lookup, key, language, params);
}

export function useModuleTranslation<K extends string>(catalog: ModuleCatalog<K>) {
  const language = useApplicationLanguageCode();
  const version = useSyncExternalStore(catalog.subscribe, catalog.version, catalog.version);

  useEffect(() => {
    if (!catalog.isLoaded(language)) void catalog.load(language).catch(() => undefined);
  }, [catalog, language]);

  const t = useCallback(
    (key: ModuleMessageKey<K>, params?: MessageParams) => formatMessage(catalog.lookup, key, language, params),
    // `version` changes when a language file finishes loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalog, language, version]
  );
  return { t, language };
}
