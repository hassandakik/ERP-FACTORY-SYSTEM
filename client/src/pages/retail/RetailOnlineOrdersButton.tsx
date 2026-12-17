import { useEffect, useState } from "react";
import { useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { apiGetFresh } from "@/lib/api/request";
import type { StaffOrderPage, StaffOrderQuery, StaffOrderDecision } from "@shared/retailOnlineOrderStaffContract";
import { parseOnlineOrderLink } from "@shared/retailOnlineOrderLink";
import { RetailOnlineOrderCard } from "./RetailOnlineOrderCard";
import { RetailOnlineOrdersFilters } from "./RetailOnlineOrdersFilters";

const endpoint = API.retailOnlineOrders.root.path;
const retailReadPrefixes: readonly string[] = [API.retailReadFamilies.retail.path, "retail-"];
const fulfillmentReadPrefixes: readonly string[] = [...retailReadPrefixes, API.retailReadFamilies.posRetail.path];
const touchesPrefix = (queryKey: readonly unknown[], prefixes: readonly string[]) =>
  queryKey.some((k) => typeof k === "string" && prefixes.some((prefix) => k.startsWith(prefix)));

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
  const [search, setSearch] = useState(initialOrder);
  const [query, setQuery] = useState(initialOrder);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const result = useQuery<StaffOrderPage>({
    queryKey: ["retail-online-orders", companyId, status, query, page],
    queryFn: ({ signal }) =>
      apiGetFresh<StaffOrderPage>(endpoint, "Inbox unavailable", {
        query: { status, search: query, page },
        signal,
      }),
    gcTime: 0,
    staleTime: 0,
    refetchInterval: 30000,
    retry: false,
  });

  async function refreshFulfillment() {
    await result.refetch();
    await queryClient.invalidateQueries({ predicate: (q) => touchesPrefix(q.queryKey, fulfillmentReadPrefixes) });
  }

  async function decide(id: string, decision: StaffOrderDecision) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await apiRequest("POST", `${endpoint}/${id}/decision`, decision);
      setMessage("Decision saved.");
      await result.refetch();
      // Held availability changed; do not keep stale catalog/inventory results.
      await queryClient.invalidateQueries({ predicate: (q) => touchesPrefix(q.queryKey, retailReadPrefixes) });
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
        search={search}
        refreshing={result.isFetching}
        onStatusChange={(next) => {
          setStatus(next);
          setPage(1);
        }}
        onSearchChange={setSearch}
        onSearch={() => {
          setQuery(search.trim());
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
