import { CodeLabel } from "@/components/CodeLabel";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { partiesHubCatalog } from "@/i18n/catalog/parties-hub";

type Party = { id: number; code: string; legalName: string; phone?: string | null; active: boolean };

/** No balance widgets, statement links, or financial export actions. */
export function RestrictedPartyDirectory({ kind, companyId }: { kind: "suppliers" | "customers"; companyId?: number }) {
  const { t } = useModuleTranslation(partiesHubCatalog);
  const [search, setSearch] = useState("");
  const { data, isError, isLoading } = useQuery<Party[]>({
    queryKey: [API[kind].list.path, companyId, "restricted-directory"],
    queryFn: async () => {
      const response = await apiRequest("GET", API[kind].list.path);
      return response.json();
    },
    enabled: companyId !== undefined,
  });
  const rows = (data ?? []).filter((row) =>
    (row.legalName + " " + row.code).toLowerCase().includes(search.toLowerCase())
  );
  return (
    <section className="space-y-3 p-4">
      <h2 className="font-semibold capitalize">
        <CodeLabel code={kind} />
      </h2>
      <p className="text-sm text-muted-foreground">{t("parties-hub.financialBalances")}</p>
      <Input
        aria-label={t("parties-hub.searchParties")}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t("parties-hub.searchNameCode")}
      />
      {isLoading && <p>{t("parties-hub.loading")}</p>}
      {isError && <p role="alert">{t("parties-hub.couldNotLoadParty")}</p>}
      {!isLoading && !isError && (
        <div className="divide-y rounded border">
          {rows.length === 0 && <p className="p-3 text-sm">{t("parties-hub.noMatchingParties")}</p>}
          {rows.map((row) => (
            <div key={row.id} className="p-3">
              <strong>{row.legalName}</strong>
              <p className="text-sm text-muted-foreground">
                {row.code}
                {row.phone ? " · " + row.phone : ""}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
