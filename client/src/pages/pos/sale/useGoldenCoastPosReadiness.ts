// Golden Coast (Supplier Partner phase 6) POS gate: whether this company's
// sales post through the atomic HADI route and whether that route is ready.
import { useQuery } from "@tanstack/react-query";
import { API } from "@/lib/api/endpoints";
import { fetchGoldenCoastPosReadiness, type GoldenCoastPosReadinessBody } from "@/lib/api/posSaleReads";

export interface GoldenCoastPosGate {
  /** The company posts POS sales through Golden Coast phase 6. */
  phase6: boolean;
  loading: boolean;
  blockers?: string[];
  parentCompanyId?: number | null;
  /** A Supplier Partner on phase 6 whose readiness says sales cannot post yet. */
  blocked: boolean;
  /** Saving waits for (or is refused by) the readiness answer. */
  saveDisabled: boolean;
  /** The readiness answer itself says canPost === false. */
  readinessBlocked: boolean;
}

export function useGoldenCoastPosReadiness(companyId: number | undefined, hasGoldenCoast: boolean): GoldenCoastPosGate {
  const { data: readiness, isLoading } = useQuery<GoldenCoastPosReadinessBody>({
    queryKey: companyId ? [API.sp.goldenCoastPosReadiness.path, companyId] : [],
    enabled: !!hasGoldenCoast && !!companyId,
    retry: false,
    queryFn: fetchGoldenCoastPosReadiness,
  });
  const phase6 = readiness?.isGoldenCoast === true;
  const blocked = hasGoldenCoast && phase6 && readiness?.canPost === false;
  return {
    phase6,
    loading: isLoading,
    blockers: readiness?.blockers,
    parentCompanyId: readiness?.parentCompanyId,
    blocked,
    saveDisabled: hasGoldenCoast && (isLoading || blocked),
    readinessBlocked: readiness?.canPost === false,
  };
}
