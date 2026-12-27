import { formatDateTime } from "@/lib/format";
import { ErrorText } from "@/components/error-help/ErrorText";
import type { DataTableColumn } from "@/components/ui/data-table";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import { StatusBadge } from "@/components/StatusBadge";
import { LoadingState, EmptyState, ErrorState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { Loader2, Bell, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog, FactorySetupMessage } from "@/i18n/catalog/factory-setup";

interface Alert {
  id: number;
  severity: "critical" | "error" | "warning" | "info";
  title: string;
  message: string | null;
  entityType: string | null;
  entityId: number | null;
  createdAt: string;
  isRead: boolean;
}

function getSeverityBadge(severity: string) {
  const visibleSeverity = severity === "error" ? "critical" : severity;
  return (
    <StatusBadge
      status={visibleSeverity}
      label={visibleSeverity}
      showIcon={false}
      data-testid={`badge-severity-${visibleSeverity}`}
    />
  );
}

const SEVERITY_TO_CREATED_AT_COLUMNS: DataTableColumn<Alert>[] = [
  {
    id: "severity",
    header: <FactorySetupMessage k="factory-setup.severity" />,
    phone: "field",
    cell: (alert) => getSeverityBadge(alert.severity),
  },
  {
    id: "title",
    header: <FactorySetupMessage k="factory-setup.title" />,
    className: "font-medium",
    cellProps: (alert) => ({ "data-testid": `text-alert-title-${alert.id}` }),
    phone: "title",
    cell: (alert) => alert.title,
  },
  {
    id: "message",
    header: <FactorySetupMessage k="factory-setup.message" />,
    className: "text-muted-foreground sm:max-w-xs sm:truncate",
    cellProps: (alert) => ({ "data-testid": `text-alert-message-${alert.id}` }),
    cell: (alert) => alert.message,
  },
  {
    id: "entity",
    header: <FactorySetupMessage k="factory-setup.entity" />,
    cellProps: (alert) => ({ "data-testid": `text-alert-entity-${alert.id}` }),
    cell: (alert) => (alert.entityType ? `${alert.entityType} #${alert.entityId ?? "?"}` : "—"),
  },
  {
    id: "createdAt",
    header: <FactorySetupMessage k="factory-setup.createdAt" />,
    className: "font-mono text-sm",
    cellProps: (alert) => ({ "data-testid": `text-alert-created-${alert.id}` }),
    cell: (alert) => formatDateTime(alert.createdAt),
  },
];

export default function FactoryAlerts() {
  const { t, tNode } = useModuleTranslation(factorySetupCatalog);
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();
  const canGenerate = recordChanges.canCreate("POST", "/api/factory/alerts/generate");
  const alertsQuery = useQuery<Alert[]>({
    queryKey: companyQueryKey("/api/factory/alerts", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    refetchInterval: 300_000,
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      await factoryApiRequest("POST", "/api/factory/alerts/generate");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/alerts"] });
    },
  });

  const markReadMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      await factoryApiRequest("POST", `/api/factory/alerts/${id}/read`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/alerts"] });
    },
  });

  const alerts = alertsQuery.data ?? [];
  const unreadCount = alerts.filter((a) => !a.isRead).length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <PageHeader title={t("factory-setup.factoryAlerts")} />
          <p className="text-muted-foreground mt-1">
            {tNode("factory-setup.unreadAlerts", {
              count: Number(unreadCount),
              unreadCount: <span data-testid="text-unread-count">{unreadCount}</span>,
            })}
          </p>
        </div>
        {canGenerate && (
          <Button
            onClick={() => generateMutation.mutate()}
            disabled={generateMutation.isPending}
            data-testid="button-generate-alerts"
          >
            {generateMutation.isPending ? (
              <Loader2 className="me-2 h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="me-2 h-4 w-4" />
            )}
            {t("factory-setup.generateAlerts")}
          </Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" />
            {t("factory-setup.alerts")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {generateMutation.isError ? (
            <ErrorText role="alert" className="mb-3 text-sm text-destructive">
              {t("factory-setup.alertGenerationFailedPlease")}
            </ErrorText>
          ) : null}
          {markReadMutation.isError ? (
            <ErrorText role="alert" className="mb-3 text-sm text-destructive">
              {t("factory-setup.couldNotMarkThe")}
            </ErrorText>
          ) : null}
          {alertsQuery.isLoading ? (
            <LoadingState title={t("factory-setup.loadingAlerts")} data-testid="loading-spinner" />
          ) : alertsQuery.isError ? (
            <ErrorState
              title={t("factory-setup.alertsCouldNotBe")}
              description={t("factory-setup.theAlertServiceDid")}
              actionLabel={t("factory-setup.tryAgain")}
              onAction={() => {
                void alertsQuery.refetch();
              }}
            />
          ) : alerts.length === 0 ? (
            <EmptyState
              title={t("factory-setup.noAlertsFound")}
              description={t("factory-setup.generatedAlertsWillAppear")}
              icon={Bell}
              data-testid="text-no-data"
            />
          ) : (
            <div className="table-responsive">
              <DataTable
                columns={[
                  ...SEVERITY_TO_CREATED_AT_COLUMNS,
                  {
                    id: "action",
                    header: t("factory-setup.action"),
                    phone: "actions",
                    cell: (alert) =>
                      !alert.isRead ? (
                        recordChanges.allowed && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => markReadMutation.mutate(alert.id)}
                            disabled={markReadMutation.isPending}
                            data-testid={`button-mark-read-${alert.id}`}
                          >
                            {t("factory-setup.markRead")}
                          </Button>
                        )
                      ) : (
                        <span className="text-xs text-muted-foreground" data-testid={`text-read-${alert.id}`}>
                          {t("factory-setup.read")}
                        </span>
                      ),
                  },
                ]}
                rows={alerts}
                rowKey={(alert) => alert.id}
                rowProps={(alert) => ({
                  className: alert.isRead ? "opacity-60" : "",
                  "data-testid": `row-alert-${alert.id}`,
                })}
                data-testid="factory-alerts-table"
              />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
