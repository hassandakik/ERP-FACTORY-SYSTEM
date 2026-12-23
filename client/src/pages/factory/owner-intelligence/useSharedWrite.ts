import { useState } from "react";
import type { IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { errorText, suiteUrl } from "./useReport";

/** Saves analytical records the whole company shares: targets, counts and stock reviews. */
export function useSharedWrite(feature: IntelligenceFeatureKey, onSaved: () => void) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const send = async (method: "POST" | "PUT" | "DELETE", path: string, body?: object) => {
    setBusy(true);
    try {
      await factoryApiRequest(method, suiteUrl(feature, path), body);
      onSaved();
      return true;
    } catch (error) {
      toast({
        title: t("factory.ownerIntelligence.theChangeWasNotSaved"),
        description: errorText(error),
        variant: "destructive",
      });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, send };
}
