import { isRoleIn, ADMIN_OR_OWNER_ROLES } from "@shared/roleGroups";
import { PaginationBar } from "@/components/PaginationBar";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { useEffect, useState } from "react";
import { useSearch } from "wouter";
import { ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { apiGetFresh } from "@/lib/api/request";
import type { StaffOrderPage, StaffOrderQuery, StaffOrderDecision } from "@shared/retailOnlineOrderStaffContract";
import { parseOnlineOrderLink } from "@shared/retailOnlineOrderLink";
import { RetailOnlineOrderCard } from "./RetailOnlineOrderCard";
import { RetailOnlineOrdersFilters } from "./RetailOnlineOrdersFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { refreshListsAndWait } from "@/lib/refreshGroups";

type StaffOrder = StaffOrderPage["orders"][number];
const ordersOf = (response: StaffOrderPage) => response.orders;
const orderKey = (order: StaffOrder) => order.id;
const mergeOrders = (_first: StaffOrderPage, orders: StaffOrder[], last: StaffOrderPage): StaffOrderPage => ({
  ...last,
  orders,
});
const endpoint = API.retailOnlineOrders.root.path;
const retailReadPrefixes: readonly string[] = [API.retailReadFamilies.retail.path, "retail-"];
const fulfillmentReadPrefixes: readonly string[] = [...retailReadPrefixes, API.retailReadFamilies.posRetail.path];
const touchesPrefix = (queryKey: readonly unknown[], prefixes: readonly string[]) =>
  queryKey.some((k) => typeof k === "string" && prefixes.some((prefix) => k.startsWith(prefix)));

export function RetailOnlineOrdersButton({ companyId }: { companyId: number }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { selectedCompany } = useCompany();
  const searchParams = useSearch();
  const linkedOrder = parseOnlineOrderLink(window.location.pathname, searchParams);
  const targetId = linkedOrder?.companyId === companyId ? linkedOrder.id : "";
  const [initialOrder, setInitialOrder] = useState(targetId);
  const [open, setOpen] = useState(Boolean(targetId));
  useEffect(() => {
    if (targetId) {
      setInitialOrder(targetId);
      setOpen(true);
    }
  }, [targetId]);
  const allowed =
    selectedCompany?.id === companyId &&
    selectedCompany.companyType === "retail" &&
    isRoleIn(ADMIN_OR_OWNER_ROLES, selectedCompany.role) &&
    !selectedCompany.assignedLocationId &&
    !selectedCompany.posViewOnly;
  if (!allowed) return null;
  return (
    <>
      <Button variant="outline" className="gap-2" onClick={() => setOpen(true)}>
        <ClipboardList className="h-4 w-4" />
        {t("retail.orders.onlineOrders")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next && initialOrder) {
            setInitialOrder("");
            const url = new URL(window.location.href);
            url.searchParams.delete("onlineOrder");
            url.searchParams.delete("orderCompany");
            window.history.replaceState(window.history.state, "", url);
          }
        }}
      >
        {open && (
          <RetailOnlineOrdersInbox
            key={`${companyId}:${initialOrder}`}
            companyId={companyId}
            initialOrder={initialOrder}
          />
        )}
      </Dialog>
    </>
  );
}

function useStaffOrders(options: {
  companyId: number;
  status: StaffOrderQuery["status"];
  query: string;
  page: number;
  setPage: (page: number) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  const { companyId, status, query, page, setPage } = options;
  return useLoadedPages({
    page,
    onPageChange: setPage,
    scope: JSON.stringify([companyId, status, query]),
    rowsOf: ordersOf,
    rowKey: orderKey,
    merge: mergeOrders,
    pageQuery: (requestedPage) => ({
      queryKey: ["retail-online-orders", companyId, status, query, requestedPage],
      queryFn: ({ signal }) =>
        apiGetFresh<StaffOrderPage>(endpoint, t("retail.inboxUnavailable"), {
          query: { status, search: query, page: requestedPage },
          signal,
        }),
      gcTime: 0,
      staleTime: 0,
      refetchInterval: 30000,
      retry: false,
    }),
  });
}

export function RetailOnlineOrdersInbox({
  companyId,
  initialOrder = "",
}: {
  companyId: number;
  initialOrder?: string;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  const [status, setStatus] = useState<StaffOrderQuery["status"]>(initialOrder ? "all" : "pending");
  const [query, setQuery] = useState(initialOrder);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const result = useStaffOrders({ companyId, status, query, page, setPage });

  async function refreshFulfillment() {
    await result.refetch();
    await refreshListsAndWait([{ predicate: (q) => touchesPrefix(q.queryKey, fulfillmentReadPrefixes) }]);
  }

  async function decide(id: string, decision: StaffOrderDecision) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await apiRequest("POST", `${endpoint}/${id}/decision`, decision);
      setMessage(t("retail.decisionSaved"));
      await result.refetch();
      // Held availability changed; do not keep stale catalog/inventory results.
      await refreshListsAndWait([{ predicate: (q) => touchesPrefix(q.queryKey, retailReadPrefixes) }]);
    } catch (error) {
      await result.refetch();
      throw error;
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{t("retail.orders.onlineOrders")}</DialogTitle>
        <DialogDescription>{t("retail.orders.reviewHint")}</DialogDescription>
      </DialogHeader>
      <RetailOnlineOrdersFilters
        status={status}
        initialOrder={initialOrder}
        refreshing={result.isFetching}
        onStatusChange={(next) => {
          setStatus(next);
          setPage(1);
        }}
        onSearch={(term) => {
          setQuery(term);
          setPage(1);
        }}
        onRefresh={() => void result.refetch()}
      />
      <p role="status" className="text-sm text-muted-foreground">
        {message}
      </p>
      {result.isError ? (
        <p role="alert">{t("retail.orders.loadFailed")}</p>
      ) : result.isLoading ? (
        <p>{t("retail.orders.loadingOrders")}</p>
      ) : result.data?.orders.length === 0 ? (
        <p>{t("retail.orders.noOrdersMatchTheseFilters")}</p>
      ) : (
        result.data?.orders.map((order) => (
          <RetailOnlineOrderCard
            key={order.id}
            order={order}
            busy={busy}
            onDecision={decide}
            onFulfilled={refreshFulfillment}
          />
        ))
      )}
      <PaginationBar
        {...result.pager}
        loadedCount={result.data?.orders.length ?? 0}
        hasMore={result.data?.hasMore ?? false}
      />
    </DialogContent>
  );
}
