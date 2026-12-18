// Extracted from ./loadingDispatchComparison.ts

/**
 * Pure comparison logic for Factory loading / truck verification.
 *
 * Option A: these calculations never change loading, scan, stock or ledger data.
 * An unplanned truck is NOT treated as having zero expected bales.
 * Phase 5 will populate article / exact-bale expected allocations.
 */
export interface ComparisonBale {
  // Link ID needed to remove a missing bale from the original loading, not its stock record.
  orderBaleId?: number;
  baleId: number;
  baleReference: string;
  articleCode: string;
  productName: string;
  weightKg: number;
}

export interface ComparisonScan extends ComparisonBale {
  scanId: string;
  dispatchId: string;
  dispatchNumber: number;
  scannedBy: string;
  scannedAt: string;
}

export interface ComparisonExpectedBale extends ComparisonBale {
  dispatchId: string;
}

export interface ComparisonExpectedArticle {
  dispatchId: string;
  articleCode: string;
  productName: string;
  expectedQty: number;
  priorityRank: number | null;
}

export interface ComparisonTrip {
  id: string;
  dispatchNumber: number;
  status: string;
  truckPlate: string | null;
}

export interface ComparisonArticleRow {
  articleCode: string;
  productName: string;
  expectedQty: number | null;
  scannedQty: number;
  matchedQty: number;
  missingQty: number | null;
  extraQty: number;
  expectedWeightKg: number | null;
  scannedWeightKg: number;
  priorityRank: number | null;
  status: "MATCH" | "MISSING" | "EXTRA" | "BOTH" | "UNPLANNED";
}

export interface ComparisonBaleFinding extends ComparisonBale {
  reason: string;
  dispatchId?: string;
  dispatchNumber?: number;
  expectedDispatchNumber?: number;
  scannedBy?: string;
  scannedAt?: string;
}

export interface LoadingDispatchComparison {
  scope: "overall" | "trip";
  dispatch: ComparisonTrip | null;
  planSource: "none" | "article" | "bale" | "mixed" | "loading";
  hasTripPlan: boolean;
  summary: {
    loadedBales: number;
    loadedWeightKg: number;
    expectedBales: number | null;
    expectedWeightKg: number | null;
    weightDifferenceKg: number | null;
    verifiedBales: number;
    verifiedWeightKg: number;
    matchedBales: number;
    missingBales: number | null;
    unexpectedBales: number;
    exactMissingBales: number;
    crossTripMisplacedBales: number;
    duplicateBales: number;
    progressPercent: number | null;
  };
  articles: ComparisonArticleRow[];
  missingBales: ComparisonBaleFinding[];
  unexpectedBales: ComparisonBaleFinding[];
  crossTripBales: ComparisonBaleFinding[];
  duplicateBales: ComparisonBaleFinding[];
  trips: Array<ComparisonTrip & { scannedBales: number; scannedWeightKg: number }>;
}

export function articleKey(value: string | null | undefined): string {
  return (value || "").trim().toUpperCase() || "(NO ARTICLE)";
}

function baleFinding(b: ComparisonBale, reason: string): ComparisonBaleFinding {
  return { ...b, reason };
}

export function scopeLoadingDispatchComparison(input: {
  loaded: ComparisonBale[];
  scans: ComparisonScan[];
  expectedBales: ComparisonExpectedBale[];
  expectedArticles: ComparisonExpectedArticle[];
  trips: ComparisonTrip[];
  selectedDispatchId?: string;
}) {
  const { loaded, scans, expectedBales, expectedArticles, trips, selectedDispatchId } = input;
  const trip = selectedDispatchId ? (trips.find((row) => row.id === selectedDispatchId) ?? null) : null;
  const byTrip = selectedDispatchId !== undefined;
  const scopedScans = byTrip ? scans.filter((s) => s.dispatchId === selectedDispatchId) : scans;
  const scopedPlannedBales = byTrip ? expectedBales.filter((b) => b.dispatchId === selectedDispatchId) : [];
  const scopedPlannedArticles = byTrip ? expectedArticles.filter((a) => a.dispatchId === selectedDispatchId) : [];
  const { loadedMap, hasTripPlan, planSource } = resolveTripPlan(
    scopedPlannedBales,
    scopedPlannedArticles,
    byTrip,
    loaded
  );
  const plannedByBale = new Map<number, ComparisonExpectedBale>();
  for (const bale of expectedBales) plannedByBale.set(bale.baleId, bale);
  const scansByBale = new Map<number, ComparisonScan[]>();
  for (const scan of scans) {
    const existing = scansByBale.get(scan.baleId) ?? [];
    existing.push(scan);
    scansByBale.set(scan.baleId, existing);
  }
  const scopedByBale = new Map<number, ComparisonScan>();
  for (const scan of scopedScans) scopedByBale.set(scan.baleId, scan);
  const activeScanIds = new Set(scopedByBale.keys());
  const selectedPlanIds = new Set(scopedPlannedBales.map((b) => b.baleId));
  const tripNumber = (id: string) => trips.find((d) => d.id === id)?.dispatchNumber;

  const missingBales: ComparisonBaleFinding[] = [];
  const unexpectedBales: ComparisonBaleFinding[] = [];
  const crossTripBales: ComparisonBaleFinding[] = [];
  const duplicateBales: ComparisonBaleFinding[] = [];

  // The overall comparison can always list exact loaded refs not yet scanned.

  groupLoadedBales();

  // Unexpected physical scans are still visible when a bale is removed from
  // the main loading after scanning, or when an exact plan assigns it elsewhere.
  for (const scan of scopedScans) {
    const indexAssignedBales = () => {
      const assigned = plannedByBale.get(scan.baleId);
      if (!loadedMap.has(scan.baleId)) {
        unexpectedBales.push({
          ...scan,
          reason: "NO_LONGER_IN_LOADING",
          dispatchId: scan.dispatchId,
          dispatchNumber: scan.dispatchNumber,
          scannedBy: scan.scannedBy,
          scannedAt: scan.scannedAt,
        });
      } else if (assigned && assigned.dispatchId !== scan.dispatchId) {
        const mismatch: ComparisonBaleFinding = {
          ...scan,
          reason: "ASSIGNED_TO_ANOTHER_TRIP",
          dispatchId: scan.dispatchId,
          dispatchNumber: scan.dispatchNumber,
          expectedDispatchNumber: tripNumber(assigned.dispatchId),
          scannedBy: scan.scannedBy,
          scannedAt: scan.scannedAt,
        };
        unexpectedBales.push(mismatch);
        if (!byTrip) {
          crossTripBales.push({ ...mismatch, reason: "SCANNED_DIFFERENT_TRIP" });
        }
      } else if (
        byTrip &&
        hasTripPlan &&
        !selectedPlanIds.has(scan.baleId) &&
        !scopedPlannedArticles.some((article) => articleKey(article.articleCode) === articleKey(scan.articleCode))
      ) {
        unexpectedBales.push({
          ...scan,
          reason: "NOT_IN_TRIP_PLAN",
          dispatchId: scan.dispatchId,
          dispatchNumber: scan.dispatchNumber,
          scannedBy: scan.scannedBy,
          scannedAt: scan.scannedAt,
        });
      }
    };
    indexAssignedBales();
  }

  // Database uniqueness should make this empty. Report anomalous data rather
  // than hiding it or treating a duplicate as a second verified bale.

  groupScans(byTrip, scansByBale, duplicateBales);
  return {
    scans,
    trips,
    trip,
    byTrip,
    scopedPlannedBales,
    scopedPlannedArticles,
    hasTripPlan,
    planSource,
    loadedMap,
    scopedByBale,
    missingBales,
    unexpectedBales,
    crossTripBales,
    duplicateBales,
  };

  function groupLoadedBales() {
    if (!byTrip) {
      for (const bale of loadedMap.values()) {
        if (!scansByBale.has(bale.baleId)) missingBales.push(baleFinding(bale, "NOT_VERIFIED_ON_ANY_TRIP"));
      }
    } else if (hasTripPlan) {
      // Exact trip missing refs are known only when an exact allocation exists.
      const collectPlannedBales = () => {
        for (const planned of scopedPlannedBales) {
          if (!activeScanIds.has(planned.baleId)) {
            const actual = loadedMap.get(planned.baleId) ?? planned;
            missingBales.push(
              baleFinding(actual, loadedMap.has(planned.baleId) ? "EXPECTED_NOT_SCANNED" : "PLAN_BALE_NO_LONGER_LOADED")
            );
            const elsewhere = (scansByBale.get(planned.baleId) ?? []).find((s) => s.dispatchId !== selectedDispatchId);
            if (elsewhere) {
              crossTripBales.push({
                ...actual,
                reason: "PLANNED_HERE_SCANNED_ELSEWHERE",
                dispatchId: elsewhere.dispatchId,
                dispatchNumber: elsewhere.dispatchNumber,
                scannedBy: elsewhere.scannedBy,
                scannedAt: elsewhere.scannedAt,
              });
            }
          }
        }
      };
      collectPlannedBales();
    }
  }
}

function resolveTripPlan(
  scopedPlannedBales: ComparisonExpectedBale[],
  scopedPlannedArticles: ComparisonExpectedArticle[],
  byTrip: boolean,
  loaded: ComparisonBale[]
) {
  const hasTripPlan = scopedPlannedBales.length > 0 || scopedPlannedArticles.length > 0;
  const planSource: LoadingDispatchComparison["planSource"] = !byTrip
    ? "loading"
    : scopedPlannedBales.length && scopedPlannedArticles.length
      ? "mixed"
      : scopedPlannedBales.length
        ? "bale"
        : scopedPlannedArticles.length
          ? "article"
          : "none";

  // Loading is authoritative for every currently loaded bale.
  const loadedMap = new Map<number, ComparisonBale>();
  for (const bale of loaded) loadedMap.set(bale.baleId, bale);
  return { loadedMap, hasTripPlan, planSource };
}

function groupScans(
  byTrip: boolean,
  scansByBale: Map<number, ComparisonScan[]>,
  duplicateBales: ComparisonBaleFinding[]
) {
  if (!byTrip) {
    for (const sameBale of scansByBale.values()) {
      if (sameBale.length <= 1) continue;
      for (const scan of sameBale.slice(1)) {
        duplicateBales.push({
          ...scan,
          reason: "DUPLICATE_ACTIVE_VERIFICATION",
          dispatchId: scan.dispatchId,
          dispatchNumber: scan.dispatchNumber,
          scannedBy: scan.scannedBy,
          scannedAt: scan.scannedAt,
        });
      }
    }
  }
}
