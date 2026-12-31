import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { ErrorText } from "@/components/error-help/ErrorText";
import { Suspense, useEffect, useState } from "react";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCompany } from "@/contexts/CompanyContext";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { propertiesContainerIntercompanyText } from "@/i18n/propertiesContainerIntercompanyTranslations";

const LinkedTradesEditor = lazy(() =>
  import("../intercompany/LinkedTradesEditor").then((module) => ({ default: module.LinkedTradesEditorContent }))
);
const IntercompanyLifecycle = lazy(() =>
  import("../intercompany/IntercompanyLifecycle").then((module) => ({ default: module.IntercompanyLifecycleContent }))
);
const API = "/api/intercompany-container-trading/lifecycle";
type Trade = {
  tradeId: number;
  physicalContainerId: number;
  sourceCompanyId: number;
  destinationCompanyId: number;
  state: string;
  landedCost: string;
  received: null | { id: number; date: string };
  canceled: null | { id: number; date: string };
};

export default function PropertiesIntercompanyContainerWorkflow({ containerId }: { containerId: number }) {
  const { selectedCompany } = useCompany();
  const copy = propertiesContainerIntercompanyText(useApplicationLanguageCode());
  const companyId = selectedCompany?.id ?? 0;
  const role = selectedCompany?.role ?? "";
  const isProperties = selectedCompany?.companyType === "properties";
  const canRead = isProperties && hasRolePermission(role, "company.privileged");
  const [tab, setTab] = useState("linked");
  const query = useQuery<{ trades: Trade[] }>({
    queryKey: companyQueryKey(API, companyId),
    enabled: isEnabled(canRead, containerId),
    queryFn: async () => {
      const response = await fetch(API, { credentials: "include" });
      const data = await response.json().catch(() => ({ message: copy.failed }));
      if (!response.ok) throw new Error(data.message ?? copy.failed);
      return data as { trades: Trade[] };
    },
    retry: false,
  });
  const { closed, trade } = resolveTradeState(query, containerId, companyId);
  useEffect(() => {
    setTab("linked");
  }, [companyId, containerId]);
  useEffect(() => {
    if (closed) setTab("lifecycle");
  }, [closed]);
  if (!isProperties) return null;
  const status = trade?.received ? copy.received : trade?.canceled ? copy.canceled : copy.active;
  const resolveCanReadQueryLoading = () =>
    canRead &&
    !query.isLoading &&
    !query.isError &&
    !trade && (
      <div className="flex flex-wrap items-center justify-between gap-3" data-testid="properties-no-linked-trade">
        <p className="text-sm text-muted-foreground">{copy.unlinked}</p>
      </div>
    );
  const renderIntercompanyLifecycle = () =>
    canRead &&
    trade && (
      <>
        <TradeSummary trade={trade} copy={copy} status={status} />
        <p className="text-xs text-muted-foreground">{closed ? copy.closed : copy.confirm}</p>
        {/* ui-unification-local-tabs: a card on the container page, and closing the container picks the tab */}
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="flex h-auto flex-wrap">
            <TabsTrigger value="linked" disabled={closed} data-testid="tab-properties-linked-po">
              {copy.linkedTab}
            </TabsTrigger>
            <TabsTrigger value="lifecycle" data-testid="tab-properties-receive-cancel">
              {copy.lifecycleTab}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="linked">
            {!closed && (
              <Suspense fallback={<p className="text-sm text-muted-foreground">{copy.loading}</p>}>
                <LinkedTradesEditor physicalContainerId={containerId} embedded />
              </Suspense>
            )}
          </TabsContent>
          <TabsContent value="lifecycle">
            <Suspense fallback={<p className="text-sm text-muted-foreground">{copy.loading}</p>}>
              <IntercompanyLifecycle physicalContainerId={containerId} embedded />
            </Suspense>
          </TabsContent>
        </Tabs>
      </>
    );
  return (
    <Card data-testid="properties-container-intercompany">
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.subtitle}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!canRead && <p className="text-sm text-muted-foreground">{copy.unauthorized}</p>}
        {canRead && query.isLoading && <p className="text-sm text-muted-foreground">{copy.loading}</p>}
        {canRead && query.isError && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {copy.failed}
          </ErrorText>
        )}
        {resolveCanReadQueryLoading()}
        {renderIntercompanyLifecycle()}
      </CardContent>
    </Card>
  );
}

function resolveTradeState(
  query: import("@tanstack/react-query").UseQueryResult<{ trades: Trade[] }, Error>,
  containerId: number,
  companyId: number
) {
  const trade = query.data?.trades.find(
    (candidate) => candidate.physicalContainerId === containerId && candidate.sourceCompanyId === companyId
  );
  const closed = Boolean(trade && (trade.received || trade.canceled || trade.state !== "active"));
  return { closed, trade };
}

function isEnabled(canRead: boolean, containerId: number) {
  return canRead && Number.isSafeInteger(containerId) && containerId > 0;
}

function TradeSummary({
  trade,
  copy,
  status,
}: {
  trade: Trade;
  copy: Record<"destination" | "landed" | "status", string>;
  status: string;
}) {
  return (
    <div className="grid gap-2 rounded-md border p-3 text-sm sm:grid-cols-3" data-testid="properties-trade-summary">
      <div>
        <span className="text-muted-foreground">{copy.destination}</span>
        <p className="font-semibold">#{trade.destinationCompanyId}</p>
      </div>
      <div>
        <span className="text-muted-foreground">{copy.landed}</span>
        <p className="font-semibold">{Number(trade.landedCost).toFixed(2)} USD</p>
      </div>
      <div>
        <span className="text-muted-foreground">{copy.status}</span>
        <p className="font-semibold">{status}</p>
      </div>
    </div>
  );
}
