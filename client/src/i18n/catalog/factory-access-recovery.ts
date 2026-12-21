/** Only the small authenticated access-recovery surface is in the startup graph. */
import { defineModuleCatalog, useModuleTranslation } from "@/i18n/moduleCatalog";
import english from "./factory-access-recovery.en.json";

export const factoryAccessRecoveryCatalog = defineModuleCatalog("factory-access-recovery", english, {
  ar: () => import("./factory-access-recovery.ar.json"),
  fr: () => import("./factory-access-recovery.fr.json"),
});

export function RecoveryMessage({ k }: { k: keyof typeof english }) {
  const { t } = useModuleTranslation(factoryAccessRecoveryCatalog);
  return t(k);
}
