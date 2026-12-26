import { ErrorText } from "@/components/error-help/ErrorText";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, FileX, Building2 } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { AgentCard } from "./AgentCard";
import { AgentCardReadOnly } from "./AgentCardReadOnly";
import type {
  CompanyViewMode,
  AgentDutyResponse,
  AgentDutyCompanySection,
  AgentDutySummary,
  AgentDutyWaSettings,
} from "./types";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";
import { mergeAgentsAcrossCompanies } from "./agentDutyMerge";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

const showAgent = (agent: AgentDutySummary) =>
  agent.activePreviewRows.length > 0 ||
  ((agent.openRows.length > 0 || agent.partialRows.length > 0) && agent.openBalance !== 0);

export function TabAgentDuty() {
  const { t, tNode } = useModuleTranslation(gitMockupCatalog);
  const { data: viewer } = useQuery(authenticatedUserQueryOptions());
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const role = viewer?.currentRole ?? viewer?.role;
  const isTester = hasRolePermission(role, "restricted.erp_tester");
  const isViewer = isExistingRecordReadOnlyRole(role);
  const restrictedViewer = isTester || isViewer;
  const [selectedMode, setCompanyMode] = useState<CompanyViewMode>("session");

  const companyMode = restrictedViewer ? "session" : selectedMode;
  const queryUrl =
    companyMode === "all" ? "/api/git/agent-duty-summary?allCompanies=true" : "/api/git/agent-duty-summary";

  const { data, isLoading, isError, error } = useQuery<AgentDutyResponse>({
    queryKey: [queryUrl, viewer?.id, role, companyId],
    enabled: !!viewer && companyId !== undefined,
    staleTime: 0,
    retry: 1,
  });

  const { data: waSettings } = useQuery<AgentDutyWaSettings>({
    queryKey: ["/api/git/agent-duty-wa-settings"],
    enabled: !restrictedViewer,
    staleTime: 120_000,
  });

  const sections: AgentDutyCompanySection[] = useMemo(
    () =>
      !data
        ? []
        : data.mode === "all"
          ? data.companies
          : [{ companyId: data.companyId, companyName: data.companyName, agents: data.agents }],
    [data]
  );

  useEffect(() => {
    const uniqueCompanyIds = [...new Set(sections.map((s) => s.companyId))];
    for (const cid of uniqueCompanyIds) {
      if (!Number.isSafeInteger(cid) || cid <= 0) continue;
      fetch(`/api/git/agent-notes-bulk/${cid}`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((body: { notes: { agentName: string; note: string }[] } | null) => {
          if (!body) return;
          for (const { agentName, note } of body.notes) {
            const key = `/api/git/agent-note/${cid}/${encodeURIComponent(agentName)}`;
            if (!queryClient.getQueryData([key])) queryClient.setQueryData([key], { note });
          }
        })
        .catch(() => {
          // Note prefetch is a cache warm-up; each note query fetches on its own otherwise.
        });

      fetch(`/api/git/agent-adjustments-bulk/${cid}`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then(
          (
            body: {
              byAgent: Record<string, { id: number; description: string; amount: number; type: string }[]>;
            } | null
          ) => {
            if (!body) return;
            for (const [agentName, adjustments] of Object.entries(body.byAgent)) {
              const key = `/api/git/agent-adjustments/${cid}/${encodeURIComponent(agentName)}`;
              if (!queryClient.getQueryData([key])) queryClient.setQueryData([key], adjustments);
            }
            const section = sections.find((s) => s.companyId === cid);
            if (section) {
              for (const agent of section.agents) {
                const key = `/api/git/agent-adjustments/${cid}/${encodeURIComponent(agent.agentName)}`;
                if (!queryClient.getQueryData([key])) queryClient.setQueryData([key], []);
              }
            }
          }
        )
        .catch(() => {
          // Adjustment prefetch is a cache warm-up; each query fetches on its own otherwise.
        });
    }
  }, [data, sections]);

  // In "all companies" mode always merge agents with the same name across companies.
  const displaySections: AgentDutyCompanySection[] = useMemo(() => {
    if (companyMode !== "all" || sections.length <= 1) return sections;
    return mergeAgentsAcrossCompanies(sections);
  }, [companyMode, sections]);

  const totalAgents = displaySections.reduce((s, c) => s + c.agents.length, 0);
  const resolveModeSelector = () => (
    <div
      className="flex flex-wrap items-center gap-2 rounded-xl py-1 max-sm:grid max-sm:grid-cols-2 max-sm:[&>button]:h-auto max-sm:[&>button]:min-w-0 max-sm:[&>button]:whitespace-normal"
      data-testid="agent-duty-mode-selector"
    >
      <Building2 className="max-sm:hidden h-3.5 w-3.5 text-muted-foreground shrink-0" />
      <span className="max-sm:hidden text-xs text-muted-foreground">{t("git-mockup.view")}</span>
      <Button
        size="sm"
        variant={companyMode === "session" ? "default" : "outline"}
        className={`min-h-9 gap-1.5 rounded-xl border px-4 text-xs font-semibold shadow-sm transition-colors ${companyMode === "session" ? "border-violet-600 bg-violet-600 text-white hover:bg-violet-500" : "border-border/60 bg-background hover:bg-violet-50 dark:hover:bg-violet-950/40"}`}
        onClick={() => setCompanyMode("session")}
        data-testid="button-agent-duty-my-company"
      >
        {t("git-mockup.myCompany")}
      </Button>
      {!restrictedViewer && (
        <Button
          size="sm"
          variant={companyMode === "all" ? "default" : "outline"}
          className={`min-h-9 gap-1.5 rounded-xl border px-4 text-xs font-semibold shadow-sm transition-colors ${companyMode === "all" ? "border-violet-600 bg-violet-600 text-white hover:bg-violet-500" : "border-border/60 bg-background hover:bg-violet-50 dark:hover:bg-violet-950/40"}`}
          onClick={() => setCompanyMode("all")}
          data-testid="button-agent-duty-all-companies"
        >
          {t("git-mockup.allAccessibleCompanies")}
        </Button>
      )}
    </div>
  );
  const modeSelector = resolveModeSelector();

  if (isLoading)
    return (
      <div className="space-y-4">
        {modeSelector}
        {[1, 2, 3].map((i) => (
          <AgentDutySkeletonCard key={i} />
        ))}
      </div>
    );

  if (isError)
    return (
      <div className="space-y-4">
        {modeSelector}
        <div className="rounded-md border border-destructive-soft-border bg-destructive-soft px-4 py-3 flex gap-3 items-start text-sm text-destructive-soft-foreground">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">{t("git-mockup.failedToLoadAgent")}</div>
            <ErrorText className="text-xs mt-0.5 text-destructive-soft-foreground">
              {(error as Error)?.message ?? t("git-mockup.networkOrServerError")}
            </ErrorText>
          </div>
        </div>
      </div>
    );

  if (totalAgents === 0)
    return (
      <div className="space-y-4">
        {modeSelector}
        <div className="rounded-md border border-dashed px-6 py-10 text-center text-muted-foreground text-sm">
          <FileX className="h-8 w-8 mx-auto mb-2 opacity-40" />
          <div className="font-medium">{t("git-mockup.noAgentDutyData")}</div>
          <div className="text-xs mt-1">
            {companyMode === "all" ? t("git-mockup.noContainersWithA") : t("git-mockup.noContainersWithA2")}
          </div>
        </div>
      </div>
    );

  return (
    <div className="space-y-5">
      {modeSelector}
      {!restrictedViewer && displaySections.some((section) => section.companyId === 0) && (
        <p className="text-sm text-muted-foreground">{t("git-mockup.combinedTotalsAreRead")}</p>
      )}
      {displaySections.map((section) => (
        <div key={section.companyId} className="space-y-4" data-testid={`company-section-${section.companyId}`}>
          {!section.agents.some(showAgent) ? (
            <div className="rounded-md border border-dashed px-4 py-6 text-center text-muted-foreground text-sm">
              <FileX className="h-6 w-6 mx-auto mb-1.5 opacity-40" />
              <div className="text-xs">
                {tNode("git-mockup.noAgentDutyData2", { companyName: section.companyName })}
              </div>
            </div>
          ) : (
            section.agents.filter(showAgent).map((agent) => {
              // The combined section uses ID 0. Never mount per-company queries or repairs for it.
              if (isViewer || !Number.isSafeInteger(section.companyId) || section.companyId <= 0) {
                return <AgentCardReadOnly key={`${section.companyId}-${agent.agentName}`} agent={agent} />;
              }
              return (
                <AgentCard
                  key={`${section.companyId}-${agent.agentName}`}
                  agent={agent}
                  companyId={section.companyId}
                  waGroupChatId={
                    !restrictedViewer
                      ? waSettings?.groups?.[agent.agentName] ||
                        waSettings?.groups?.[agent.agentName.toUpperCase()] ||
                        undefined
                      : undefined
                  }
                />
              );
            })
          )}
        </div>
      ))}
    </div>
  );
}

function AgentDutySkeletonCard() {
  return (
    <div className="rounded-md border overflow-hidden">
      <Skeleton className="h-9 w-full rounded-none" />
      <div className="grid grid-cols-2 sm:grid-cols-4 sm:divide-x border-b">
        {[1, 2, 3, 4].map((j) => (
          <div key={j} className="px-2 py-3 space-y-1.5">
            <Skeleton className="h-2.5 w-20 mx-auto" />
            <Skeleton className="h-4 w-16 mx-auto" />
            <Skeleton className="h-2 w-12 mx-auto" />
          </div>
        ))}
      </div>
      <div className="p-3 space-y-1.5">
        {[1, 2, 3].map((j) => (
          <Skeleton key={j} className="h-5 w-full" />
        ))}
      </div>
    </div>
  );
}
