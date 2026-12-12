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
import { Fragment, createElement, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { formatMessage, formatMessageParts, type MessageParams, type PluralBaseKey } from "@shared/i18n/messageFormat";
import { getInterfaceLanguage, subscribeInterfaceLanguage } from "@/i18n/interfaceLanguageStore";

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

/** Like translateModuleText, but placeholders may hold React nodes (icons, links, formatted values). */
export function translateModuleNode<K extends string>(
  catalog: ModuleCatalog<K>,
  key: ModuleMessageKey<K>,
  language: ApplicationLanguage,
  params: Readonly<Record<string, ReactNode>>
): ReactNode {
  if (!catalog.isLoaded(language)) void catalog.load(language).catch(() => undefined);
  return createElement(Fragment, null, ...formatMessageParts(catalog.lookup, key, language, params));
}

export function useModuleTranslation<K extends string>(catalog: ModuleCatalog<K>) {
  const language = useSyncExternalStore(subscribeInterfaceLanguage, getInterfaceLanguage, () => "en" as const);
  const version = useSyncExternalStore(catalog.subscribe, catalog.version, catalog.version);

  useEffect(() => {
    if (!catalog.isLoaded(language)) void catalog.load(language).catch(() => undefined);
  }, [catalog, language]);

  return useMemo(() => {
    // Rebuilt when a language file finishes loading (`version`) so memoized children re-render.
    void version;
    return {
      language,
      t: (key: ModuleMessageKey<K>, params?: MessageParams) => formatMessage(catalog.lookup, key, language, params),
      tNode: (key: ModuleMessageKey<K>, params: Readonly<Record<string, ReactNode>>) =>
        createElement(Fragment, null, ...formatMessageParts(catalog.lookup, key, language, params)),
    };
  }, [catalog, language, version]);
}
