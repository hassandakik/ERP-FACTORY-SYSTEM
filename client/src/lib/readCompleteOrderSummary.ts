// Compatibility entry point for Factory order-list pages. The paged, company-scoped
// API reader lives with the typed client; callers and test injection remain unchanged.
export { readCompleteOrderSummary, type CompleteOrderList } from "@/lib/api/readCompleteOrderSummary";
