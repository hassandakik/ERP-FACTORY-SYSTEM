import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { SearchField } from "@/components/ui/search-field";
import { readApiJson } from "@/lib/queryClientGetQueryFn";
import { useEffect, useState } from "react";
import { useSearch } from "wouter";
import { useQuery, type Query } from "@tanstack/react-query";
import { ClipboardList, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCompany } from "@/contexts/CompanyContext";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { StaffOrderPage, StaffOrderQuery, StaffOrderDecision } from "@shared/retailOnlineOrderStaffContract";
import { parseOnlineOrderLink } from "@shared/retailOnlineOrderLink";
import { RetailOnlineOrderCard } from "./RetailOnlineOrderCard";

const endpoint = erpEndpoints.retailOnlineOrders;
/** Retail catalog/inventory query keys, with and without the Retail POS reads. */
const RETAIL_PREFIXES = [erpEndpoints.retailPrefix, "retail-"];
const RETAIL_AND_POS_PREFIXES = [...RETAIL_PREFIXES, erpEndpoints.posRetailPrefix];
const queryKeyStartsWith = (prefixes: string[]) => (query: Query) =>
  query.queryKey.some((k) => typeof k === "string" && prefixes.some((prefix) => k.startsWith(prefix)));
const statuses: StaffOrderQuery["status"][] = [
  "pending",
  "approved",
  "rejected",
  "cancelled",
  "expired",
  "completed",
  "all",
];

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
  const params = new URLSearchParams({ status, search: query, page: String(page) });
  const result = useQuery<StaffOrderPage>({
    queryKey: ["retail-online-orders", companyId, status, query, page],
    queryFn: ({ signal }) => readApiJson(endpoint + "?" + params, { signal, cache: "no-store", on401: "throw" }),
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
      await apiRequest("POST", endpoint + "/" + id + "/decision", decision);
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
      <div className="flex flex-wrap items-end gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" type="button">
              Status · {status}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuRadioGroup
              value={status}
              onValueChange={(value) => {
                const next = statuses.find((item) => item === value);
                if (next) {
                  setStatus(next);
                  setPage(1);
                }
              }}
            >
              {statuses.map((s) => (
                <DropdownMenuRadioItem key={s} value={s}>
                  {s[0].toUpperCase() + s.slice(1)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <OrderSearch
          initialOrder={initialOrder}
          onSearch={(term) => {
            setQuery(term);
            setPage(1);
          }}
        />
        <Button
          variant="outline"
          size="icon"
          aria-label="Refresh inbox"
          disabled={result.isFetching}
          onClick={() => void result.refetch()}
        >
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>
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

function OrderSearch({ initialOrder, onSearch }: { initialOrder: string; onSearch: (term: string) => void }) {
  const [search, setSearch] = useState(initialOrder);
  const submit = () => onSearch(search.trim());
  return (
    <div role="search" className="flex min-w-0 flex-1 flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1 text-sm">
        <label htmlFor="online-order-search">Customer, phone or reference</label>
        <SearchField
          id="online-order-search"
          aria-label="Customer, phone or reference"
          maxLength={120}
          value={search}
          onValueChange={setSearch}
          propagateEscape
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit();
            }
          }}
        />
      </div>
      <Button type="button" variant="outline" onClick={submit}>
        Search
      </Button>
    </div>
  );
}
