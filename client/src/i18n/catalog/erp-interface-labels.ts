/** Stable ERP form and report labels shared across feature modules. */
import { createElement } from "react";
import { defineModuleCatalog, useModuleTranslation } from "@/i18n/moduleCatalog";
import english from "./erp-interface-labels.en.json";

export const erpInterfaceLabelsCatalog = defineModuleCatalog("erp-interface-labels", english, {
  ar: () => import("./erp-interface-labels.ar.json"),
  fr: () => import("./erp-interface-labels.fr.json"),
});

type LabelKey = {
  [K in keyof typeof english]: K extends `erp-interface-labels.${infer Label}` ? Label : never;
}[keyof typeof english];

/** A keyed label that updates when the selected interface language changes. */
export function UiLabel({ k }: { k: LabelKey }) {
  const { t } = useModuleTranslation(erpInterfaceLabelsCatalog);
  return t(`erp-interface-labels.${k}`);
}

/** Render a reactive keyed label inside existing inline JSX without an extra DOM wrapper. */
export function uiLabel(key: LabelKey) {
  return createElement(UiLabel, { k: key });
}
