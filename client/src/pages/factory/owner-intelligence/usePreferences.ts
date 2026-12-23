import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import { DEFAULT_PREFERENCES, type IntelligencePreferences } from "@shared/factoryIntelligence/requests";
import { useToast } from "@/hooks/use-toast";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { errorText, suiteUrl, useSuiteCompany } from "./useReport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";

/** The reader's own layout for this page in this company; the screen changes at once, the server follows. */
export function usePreferences(feature: IntelligenceFeatureKey) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { companyId } = useSuiteCompany();
  const client = useQueryClient();
  const { toast } = useToast();
  const queryKey = companyQueryKey(suiteUrl(feature, "preferences"), companyId);
  const query = useQuery<IntelligencePreferences>({
    queryKey,
    enabled: !!companyId,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const save = async (change: Partial<IntelligencePreferences>) => {
    const before = client.getQueryData<IntelligencePreferences>(queryKey) ?? DEFAULT_PREFERENCES;
    const next = { ...before, ...change };
    client.setQueryData(queryKey, next);
    try {
      await factoryApiRequest("PUT", suiteUrl(feature, "preferences"), next);
    } catch (error) {
      client.setQueryData(queryKey, before);
      toast({
        title: t("factory.ownerIntelligence.theLayoutWasNotSaved"),
        description: errorText(error),
        variant: "destructive",
      });
    }
  };
  return { preferences: query.data ?? DEFAULT_PREFERENCES, ready: query.isSuccess || query.isError, save };
}
export type PreferencesState = ReturnType<typeof usePreferences>;
