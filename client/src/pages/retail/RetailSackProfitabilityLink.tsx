import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { ChartNoAxesCombined } from "lucide-react";
import { Link } from "wouter";
import { useCan } from "@/hooks/useCan";
import { useCompany } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { profitHref } from "./retailSackProfitabilityFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export function useSackProfitabilityAccess(companyId?: number) {
  const { selectedCompany, isCheckingCompanySession } = useCompany();
  const legacyAllowed =
    !isCheckingCompanySession &&
    selectedCompany?.companyType === "retail" &&
    !hasRolePermission(selectedCompany.role, "pos.terminal") &&
    (companyId === undefined || selectedCompany.id === companyId);
  const analytics = useCan("retail.stock_items", "view", {
    featureKey: "mod_analytics",
    legacyAllowed,
  });
  const costs = useCan("retail.stock_items", "view", {
    featureKey: "fld_cost_price",
    legacyAllowed,
  });
  const margins = useCan("retail.stock_items", "view", {
    featureKey: "fld_profit_margin",
    legacyAllowed,
  });
  return [analytics, costs, margins].find((result) => !result.allowed) ?? analytics;
}

export function RetailSackProfitabilityLink({
  companyId,
  sackId,
  basePath = "/retail/inventory",
}: {
  companyId: number;
  sackId?: number;
  basePath?: string;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  const access = useSackProfitabilityAccess(companyId);
  if (!access.allowed) return null;
  const params = new URLSearchParams();
  if (sackId) params.set("sackId", String(sackId));
  return (
    <Button variant="outline" size={sackId ? "sm" : "default"} className={sackId ? undefined : "h-11 gap-2"} asChild>
      <Link href={profitHref(basePath, companyId, params)}>
        <ChartNoAxesCombined className="h-4 w-4" />
        {sackId ? t("retail.viewSackProfitability") : t("retail.sackProfitability2")}
      </Link>
    </Button>
  );
}
