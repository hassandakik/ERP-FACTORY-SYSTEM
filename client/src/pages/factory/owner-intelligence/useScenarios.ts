import { useQuery } from "@tanstack/react-query";
import type { SavedScenario, ScenarioFeature } from "@shared/factoryIntelligence/requests";
import { useToast } from "@/hooks/use-toast";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { errorText, suiteUrl, useSuiteCompany } from "./useReport";
import { refreshListsAndWait } from "@/lib/refreshGroups";

/** Saved what-if inputs of one feature. A scenario holds assumptions only; it never changes a price or a plan elsewhere. */
export function useScenarios<Payload>(feature: ScenarioFeature) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { companyId } = useSuiteCompany();
  const { toast } = useToast();
  const url = suiteUrl(feature, "scenarios");
  const queryKey = companyQueryKey(url, companyId);
  const query = useQuery<SavedScenario<Payload>[]>({
    queryKey,
    enabled: !!companyId,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const run = async (method: "POST" | "PUT" | "DELETE", path: string, body?: { name?: string; payload?: Payload }) => {
    try {
      const response = await factoryApiRequest(method, `${url}${path}`, body);
      const saved = (await response.json()) as SavedScenario<Payload>;
      await refreshListsAndWait([queryKey]);
      return saved;
    } catch (error) {
      toast({
        title: t("factory.ownerIntelligence.theScenarioWasNotSaved"),
        description: errorText(error),
        variant: "destructive",
      });
      return null;
    }
  };
  return {
    scenarios: query.data ?? [],
    create: (name: string, payload: Payload) => run("POST", "", { name, payload }),
    update: (id: number, change: { name?: string; payload?: Payload }) => run("PUT", `/${id}`, change),
    remove: (id: number) => run("DELETE", `/${id}`),
  };
}
export type ScenarioStore<Payload> = ReturnType<typeof useScenarios<Payload>>;
