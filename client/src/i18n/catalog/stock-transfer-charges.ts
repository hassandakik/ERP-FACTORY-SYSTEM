import type { MessageParams } from "@shared/i18n/messageFormat";
import { getInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import { defineModuleCatalog, translateModuleText, useModuleTranslation } from "@/i18n/moduleCatalog";
import english from "./stock-transfer-charges.en.json";

export const stockTransferChargesCatalog = defineModuleCatalog("stock-transfer-charges", english, {
  ar: () => import("./stock-transfer-charges.ar.json"),
  fr: () => import("./stock-transfer-charges.fr.json"),
});

export function stockTransferChargeText(key: keyof typeof english, params?: MessageParams): string {
  return translateModuleText(stockTransferChargesCatalog, key, getInterfaceLanguage(), params);
}

export function useStockTransferChargeText() {
  return useModuleTranslation(stockTransferChargesCatalog).t;
}
