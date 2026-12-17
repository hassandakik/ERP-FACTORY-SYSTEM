import { useEffect, useState } from "react";
import { useSearch } from "wouter";
import { useQuery, type Query } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCompany } from "@/contexts/CompanyContext";
import { apiGet } from "@/lib/api/request";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { StaffOrderPage, StaffOrderQuery, StaffOrderDecision } from "@shared/retailOnlineOrderStaffContract";
import { parseOnlineOrderLink } from "@shared/retailOnlineOrderLink";
import { RetailOnlineOrderCard } from "./RetailOnlineOrderCard";
import { RetailOnlineOrdersFilters } from "./RetailOnlineOrdersFilters";

const endpoint = erpEndpoints.retailOnlineOrders;
/** Retail catalog/inventory query keys, with and without the Retail POS reads. */
const RETAIL_PREFIXES = [erpEndpoints.retailPrefix, "retail-"];
const RETAIL_AND_POS_PREFIXES = [...RETAIL_PREFIXES, erpEndpoints.posRetailPrefix];
const queryKeyStartsWith = (prefixes: string[]) => (query: Query) =>
  query.queryKey.some((k) => typeof k === "string" && prefixes.some((prefix) => k.startsWith(prefix)));
export function RetailOnlineOrdersButton({ companyId }: { companyId: number }) {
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
    ["Owner", "Admin"].includes(selectedCompany.role ?? "") &&
    !selectedCompany.assignedLocationId &&
    !selectedCompany.posViewOnly;
  if (!allowed) return null;
  return (
    <>
      <Button variant="outline" className="h-11 gap-2" onClick={() => setOpen(true)}>
        <ClipboardList className="h-4 w-4" />
        Online orders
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

export function RetailOnlineOrdersInbox({
  companyId,
  initialOrder = "",
}: {
  companyId: number;
  initialOrder?: string;
}) {
  const [status, setStatus] = useState<StaffOrderQuery["status"]>(initialOrder ? "all" : "pending");
  const [query, setQuery] = useState(initialOrder);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const result = useQuery<StaffOrderPage>({
    queryKey: ["retail-online-orders", companyId, status, query, page],
    queryFn: ({ signal }) =>
      apiGet<StaffOrderPage>(endpoint, { query: { status, search: query, page }, signal, cache: "no-store" }),
    gcTime: 0,
    staleTime: 0,
    refetchInterval: 30000,
    retry: false,
  });

  async function refreshFulfillment() {
    await result.refetch();
    await queryClient.invalidateQueries({
      predicate: queryKeyStartsWith(RETAIL_AND_POS_PREFIXES),
    });
  }

  async function decide(id: string, decision: StaffOrderDecision) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await apiRequest("POST", erpEndpoints.retailOnlineOrderDecision(id), decision);
      setMessage("Decision saved.");
      await result.refetch();
      // Held availability changed; do not keep stale catalog/inventory results.
      await queryClient.invalidateQueries({
        predicate: queryKeyStartsWith(RETAIL_PREFIXES),
      });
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
        <DialogTitle>Online orders</DialogTitle>
        <DialogDescription>
          Review customer reservations and release or approve stock. Approval does not post a sale.
        </DialogDescription>
      </DialogHeader>
      <RetailOnlineOrdersFilters
        status={status}
        initialSearch={initialOrder}
        refreshing={result.isFetching}
        onStatusChange={(next) => {
          setStatus(next);
          setPage(1);
        }}
        onSearch={(next) => {
          setQuery(next);
          setPage(1);
        }}
        onRefresh={() => void result.refetch()}
      />
      <p role="status" className="text-sm text-muted-foreground">
        {message}
      </p>
      {result.isError ? (
        <p role="alert">Unable to load online orders. Check your access and refresh.</p>
      ) : result.isLoading ? (
        <p>Loading orders…</p>
      ) : result.data?.orders.length === 0 ? (
        <p>No orders match these filters.</p>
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
      <div className="flex justify-between items-center gap-2">
        <Button variant="outline" disabled={page === 1 || result.isFetching} onClick={() => setPage((p) => p - 1)}>
          Previous
        </Button>
        <span className="text-sm">Page {page}</span>
        <Button
          variant="outline"
          disabled={!result.data?.hasMore || result.isFetching || page >= 10000}
          onClick={() => setPage((p) => p + 1)}
        >
          Next
        </Button>
      </div>
    </DialogContent>
  );
}
