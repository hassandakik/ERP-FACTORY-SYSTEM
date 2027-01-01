// Extracted from ./TabDetail.tsx
import type { Dispatch, SetStateAction } from "react";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { searchAny } from "@shared/searchNormalization";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { Button } from "@/components/ui/button";
import { Building2, Boxes, Truck, Anchor, FileCheck2 } from "lucide-react";
import { gitContainersUrl } from "./helpers";
import { useCompany } from "@/contexts/CompanyContext";
import { gitDetailTotals } from "./gitFlatHeaders";
import { gitDetailCompany, groupGitDetailCompanies, isCompleteGitReport } from "./gitReportScope";
import type { GitContainersResponse, EnrichedContainerApi, CompanyViewMode } from "./types";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog, gitMockupText } from "@/i18n/catalog/git-mockup";

/** Shows the current company only. */
function MyCompanyButton({
  companyMode,
  setCompanyMode,
}: {
  companyMode: CompanyViewMode;
  setCompanyMode: Dispatch<SetStateAction<CompanyViewMode>>;
}) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <Button
      size="sm"
      variant={companyMode === "session" ? "default" : "outline"}
      className="gap-1.5"
      onClick={() => setCompanyMode("session")}
      data-testid="button-detail-my-company"
    >
      {t("git-mockup.myCompany")}
    </Button>
  );
}

export function useTabDetailState() {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const { data: viewer } = useQuery(authenticatedUserQueryOptions());
  const { selectedCompany } = useCompany();
  const activeCompanyId = selectedCompany?.id;
  const role = viewer?.currentRole ?? viewer?.role;
  const isTester = hasRolePermission(role, "restricted.erp_tester");
  const isViewer = isExistingRecordReadOnlyRole(role);
  const restrictedViewer = isTester || isViewer;
  const [selectedMode, setCompanyMode] = useState<CompanyViewMode>("session");
  const [view, setView] = useState<"workbook" | "flat">("workbook");
  const [search, setSearch] = useState("");

  const companyMode = restrictedViewer ? "session" : selectedMode;
  const flatScope = JSON.stringify([viewer?.id, role, activeCompanyId, companyMode]);
  const queryUrl = gitContainersUrl({ allCompanies: companyMode === "all" });

  const { data, isLoading, isError, error } = useQuery<GitContainersResponse>({
    queryKey: [queryUrl, flatScope],
    enabled: !!viewer && activeCompanyId !== undefined,
    staleTime: 60_000,
    retry: 1,
  });

  const scopeMismatch =
    data && activeCompanyId !== undefined && !isCompleteGitReport(data, companyMode, activeCompanyId);
  const allContainers: EnrichedContainerApi[] = useMemo(
    () => (!scopeMismatch && !isError ? (data?.containers ?? []) : []),
    [data?.containers, isError, scopeMismatch]
  );

  const filtered = useMemo(() => {
    if (!search) return allContainers;
    return allContainers.filter((r) =>
      searchAny(
        search,
        r.containerNumber,
        gitDetailCompany(r).name,
        r.shopName,
        r.transporter,
        r.agent,
        r.numberPlate,
        r.trackingLocation,
        r.supplierName,
        r.supplierCode
      )
    );
  }, [allContainers, search]);

  const totals = useMemo(() => gitDetailTotals(filtered), [filtered]);

  const companies = useMemo(() => groupGitDetailCompanies(filtered), [filtered]);

  // Derive the overview from the exact same filtered, company-scoped rows as the workbook.
  // Never show illustrative counts from the design mockup in production.
  const statusSummary = useMemo(
    () => ({
      inTransit: filtered.filter((r) => ["OTW", "Sea", "Left Dar", "At Border", "In Transit"].includes(r.status))
        .length,
      portDocsPending: filtered.filter((r) => r.status === "At Port" && !r.docReceived).length,
      docsReceived: filtered.filter((r) => !!r.docReceived).length,
    }),
    [filtered]
  );

  const summaryCards = [
    {
      label: t("git-mockup.totalContainers"),
      value: filtered.length,
      icon: Boxes,
      style: "border-brand-soft-border bg-brand-soft ",
      iconStyle: "bg-brand/15 text-brand-soft-foreground",
    },
    {
      label: t("git-mockup.inTransit"),
      value: statusSummary.inTransit,
      icon: Truck,
      style: "border-success-soft-border bg-success-soft ",
      iconStyle: "bg-success-soft text-success-soft-foreground",
    },
    {
      label: t("git-mockup.atPortDocsMissing2"),
      value: statusSummary.portDocsPending,
      icon: Anchor,
      style: "border-warning-soft-border bg-warning-soft ",
      iconStyle: "bg-warning-soft text-warning-soft-foreground",
    },
    {
      label: t("git-mockup.docsReceived"),
      value: statusSummary.docsReceived,
      icon: FileCheck2,
      style: "border-brand-soft-border bg-brand-soft ",
      iconStyle: "bg-brand/15 text-brand-soft-foreground",
    },
  ];

  const modeSelector = (
    <div
      className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card/80 p-2 shadow-sm max-sm:grid max-sm:grid-cols-2 max-sm:[&>button]:h-auto max-sm:[&>button]:min-w-0 max-sm:[&>button]:whitespace-normal max-sm:[&>button]:py-2"
      data-testid="detail-mode-selector"
    >
      <Building2 className="max-sm:hidden h-3.5 w-3.5 text-muted-foreground shrink-0" />
      <span className="max-sm:hidden text-xs text-muted-foreground">{t("git-mockup.view")}</span>
      <MyCompanyButton companyMode={companyMode} setCompanyMode={setCompanyMode} />
      {!restrictedViewer && (
        <Button
          size="sm"
          variant={companyMode === "all" ? "default" : "outline"}
          className="gap-1.5"
          onClick={() => setCompanyMode("all")}
          data-testid="button-detail-all-companies"
        >
          {t("git-mockup.allAccessibleCompanies")}
        </Button>
      )}
    </div>
  );
  return {
    view,
    setView,
    search,
    setSearch,
    isLoading,
    isError: isError || !!scopeMismatch,
    error: scopeMismatch ? new Error(gitMockupText("git-mockup.theServerDidNot2")) : error,
    flatScope,
    allContainers,
    filtered,
    totals,
    companies,
    summaryCards,
    modeSelector,
  };
}
