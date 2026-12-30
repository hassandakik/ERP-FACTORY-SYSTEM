/** Read-only release-preflight status for privileged ERP and Factory administrators. */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { ErrorText } from "@/components/error-help/ErrorText";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ShieldCheck, RefreshCw, AlertTriangle } from "lucide-react";
import { readCostCenterApi } from "@/api/costCentersApi";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog } from "@/i18n/catalog/financial";

type Readiness = {
  structuralReady: boolean;
  tables: Array<{ name: string; exists: boolean; rlsEnabled: boolean; forceRls: boolean }>;
  missingTriggers: string[];
  missingFunctions: string[];
  warning: string;
};
export function CostCenterReleaseReadiness({ baseUrl }: { baseUrl: string }) {
  const { t: mt } = useModuleTranslation(financialCatalog);
  const { selectedCompany } = useCompany();
  const role = selectedCompany?.role || "";
  const canInspect = hasRolePermission(role, "company.privileged");
  const { data, error, isLoading, refetch } = useQuery<Readiness>({
    queryKey: [baseUrl, selectedCompany?.id, "release-readiness"],
    queryFn: () => readCostCenterApi<Readiness>(baseUrl + "/release-readiness"),
    enabled: canInspect && !!selectedCompany?.id,
    staleTime: 60000,
    retry: false,
  });
  if (!canInspect) return null;
  const missingTables = data?.tables.filter((t) => !t.exists || !t.rlsEnabled || !t.forceRls) || [];
  return (
    <Card data-testid="cost-center-release-readiness">
      <CardContent className="p-3 sm:p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" /> {mt("financial.costCenterDatabase")}
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {data && (
              <Badge variant={data.structuralReady ? "secondary" : "destructive"}>
                {data.structuralReady ? mt("financial.structurePresent") : mt("financial.migration")}
              </Badge>
            )}
            <Button size="sm" variant="ghost" onClick={() => void refetch()}>
              <RefreshCw className="h-3 w-3 me-1" /> {mt("financial.recheck")}
            </Button>
          </div>
        </div>
        {isLoading && <p className="text-xs text-muted-foreground">{mt("financial.inspectingRequired")}</p>}
        {error && (
          <ErrorText role="alert" className="text-xs text-destructive">
            {mt("financial.readinessCouldNot")}
          </ErrorText>
        )}
        {data && <ReadinessDetails data={data} missingTables={missingTables} />}
      </CardContent>
    </Card>
  );
}

function ReadinessDetails({
  data,
  missingTables,
}: {
  data: Readiness;
  missingTables: { name: string; exists: boolean; rlsEnabled: boolean; forceRls: boolean }[];
}) {
  const { tNode: mtNode, t: mt } = useModuleTranslation(financialCatalog);
  return (
    <>
      <p className="text-xs text-muted-foreground">{data.warning}</p>
      {!data.structuralReady && (
        <div className="space-y-1 text-xs">
          {missingTables.length > 0 && (
            <p>
              <AlertTriangle className="inline w-3 h-3 me-1" />
              Tables/RLS: {missingTables.map((t) => t.name).join(", ")}
            </p>
          )}
          {data.missingTriggers.length > 0 && (
            <p>
              {mtNode("financial.triggers", {
                missingTriggers: data.missingTriggers.join(", "),
              })}
            </p>
          )}
          {data.missingFunctions.length > 0 && (
            <p>
              {mtNode("financial.functions", {
                missingFunctions: data.missingFunctions.join(", "),
              })}
            </p>
          )}
        </div>
      )}
      {data.structuralReady && <p className="text-xs text-muted-foreground">{mt("financial.structureAloneNot")}</p>}
    </>
  );
}
