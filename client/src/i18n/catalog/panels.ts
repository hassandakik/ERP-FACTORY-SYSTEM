/**
 * Text of the panels and dialogs that load on demand. It is separate from the
 * shell catalog so that text is not part of what every page loads at start.
 */
import type { ReactNode } from "react";
import type { MessageParams } from "@shared/i18n/messageFormat";
import { getInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import {
  defineModuleCatalog,
  translateModuleText,
  useModuleTranslation,
  type ModuleMessageKey,
} from "@/i18n/moduleCatalog";
import english from "./panels.en.json";

export const panelsCatalog = defineModuleCatalog("panels", english, {
  ar: () => import("./panels.ar.json"),
  fr: () => import("./panels.fr.json"),
});

export type PanelsMessageKey = ModuleMessageKey<Extract<keyof typeof english, string>>;

/** For code outside components (event handlers, toasts): uses the interface language at call time. */
export function panelsText(key: PanelsMessageKey, params?: MessageParams): string {
  return translateModuleText(panelsCatalog, key, getInterfaceLanguage(), params);
}

/** Text in JSX built outside a component body (render helpers, column definitions); follows the language. */
export function PanelsMessage({ k, params }: { k: PanelsMessageKey; params?: Readonly<Record<string, ReactNode>> }) {
  const { t, tNode } = useModuleTranslation(panelsCatalog);
  return params ? tNode(k, params) : t(k);
}
