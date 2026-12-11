import { companyQueryKey } from "@/lib/companyQueryScope";

/**
 * The monthly production matrix cache key. It carries the company and the role the
 * matrix is read with, so the Daily Production preload lands where the page reads.
 */
export function monthlyProductionMatrixQueryKey(company: { id: number; role?: string | null } | null | undefined) {
  return companyQueryKey("/api/factory/monthly-production-matrix", company?.id, company?.role ?? null);
}
