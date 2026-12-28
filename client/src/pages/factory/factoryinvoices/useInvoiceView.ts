import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
import { useLinkParams } from "@/hooks/use-link-params";
import type { StatusFilter } from "./types";

/** Browsing state of the invoices list, kept for one visit. */
export const useInvoiceView = scopedHistoryViewState("factory-invoices");

/** The status tab. A link with `?status=all` opens the list on every status instead of Loading. */
export function useInvoiceStatusFilter() {
  const { status } = useLinkParams(["status"]);
  return useInvoiceView<StatusFilter>("statusFilter", status === "all" ? "ALL" : "LOADING");
}
