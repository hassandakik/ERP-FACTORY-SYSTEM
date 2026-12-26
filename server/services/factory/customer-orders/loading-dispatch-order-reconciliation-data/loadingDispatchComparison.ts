import {
  scopeLoadingDispatchComparison,
  articleKey,
  type ComparisonBale,
  type ComparisonScan,
  type ComparisonExpectedBale,
  type ComparisonTrip,
  type ComparisonArticleRow,
  type ComparisonBaleFinding,
  type LoadingDispatchComparison,
  type ComparisonExpectedArticle,
} from "./scopeLoadingDispatchComparison";
export type {
  ComparisonBale,
  ComparisonScan,
  ComparisonExpectedBale,
  ComparisonTrip,
  ComparisonArticleRow,
  ComparisonBaleFinding,
  LoadingDispatchComparison,
  ComparisonExpectedArticle,
} from "./scopeLoadingDispatchComparison";

function weight(n: number): number {
  return Number.isFinite(n) ? n : 0;
}
function roundKg(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** UNPLANNED without an expectation; otherwise BOTH, MISSING, EXTRA or MATCH from the shortfall and surplus. */
function articleStatus(
  expectedQty: number | null,
  missingQty: number | null,
  extraQty: number
): ComparisonArticleRow["status"] {
  if (expectedQty === null) return "UNPLANNED";
  const missing = (missingQty ?? 0) > 0;
  if (missing && extraQty > 0) return "BOTH";
  if (missing) return "MISSING";
  return extraQty > 0 ? "EXTRA" : "MATCH";
}

export function compareFactoryLoadingDispatch(input: {
  loaded: ComparisonBale[];
  scans: ComparisonScan[];
  expectedBales: ComparisonExpectedBale[];
  expectedArticles: ComparisonExpectedArticle[];
  trips: ComparisonTrip[];
  selectedDispatchId?: string;
}): LoadingDispatchComparison {
  const loadingDispatchComparison = scopeLoadingDispatchComparison(input);
  const {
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
  } = loadingDispatchComparison;

  const groups = new Map<string, Accumulator>();
  function group(code: string, name = ""): Accumulator {
    const key = articleKey(code);
    let found = groups.get(key);
    if (!found) {
      found = {
        articleCode: key,
        productName: name,
        loadedQty: 0,
        loadedWeightKg: 0,
        scannedQty: 0,
        scannedWeightKg: 0,
        matchedQty: 0,
        plannedQty: null,
        plannedWeightKg: 0,
        exactPlannedQty: 0,
        hasExactPlan: false,
        priorityRank: null,
      };
      groups.set(key, found);
    }
    if (name && !found.productName) found.productName = name;
    return found;
  }

  accumulateActualBales(loadedMap, group, scopedByBale);

  accumulateExpectedBales(byTrip, scopedPlannedBales, loadedMap, group, scopedPlannedArticles);
  // Exact assigned references must override a superficial article-level
  // quantity match: 6 different scanned bales cannot satisfy 6 planned IDs.
  const exactMissingByArticle = new Map<string, number>();
  const updateExactMissingByArticle = () => {
    for (const bale of missingBales) {
      const k = articleKey(bale.articleCode);
      exactMissingByArticle.set(k, (exactMissingByArticle.get(k) ?? 0) + 1);
    }
  };
  updateExactMissingByArticle();
  const unexpectedByArticle = new Map<string, number>();
  for (const bale of unexpectedBales) {
    const k = articleKey(bale.articleCode);
    unexpectedByArticle.set(k, (unexpectedByArticle.get(k) ?? 0) + 1);
  }

  const articles: ComparisonArticleRow[] = [...groups.values()]
    .filter((g) => !byTrip || g.scannedQty > 0 || g.plannedQty !== null)
    .map((g) => {
      const resolveHasTripPlanPlanned = () => (!hasTripPlan ? null : (g.plannedQty ?? 0));
      const expectedQty = !byTrip ? g.loadedQty : resolveHasTripPlanPlanned();
      // A trip without a plan has no meaningful missing/extra count for
      // individual article types: 0 expected would incorrectly mean "extra".
      const missingQty =
        expectedQty === null
          ? null
          : Math.max(
              0,
              expectedQty - (byTrip ? g.scannedQty : g.matchedQty),
              byTrip ? (exactMissingByArticle.get(g.articleCode) ?? 0) : 0
            );
      const extraQty =
        expectedQty === null
          ? 0
          : byTrip
            ? Math.max(0, g.scannedQty - expectedQty, unexpectedByArticle.get(g.articleCode) ?? 0)
            : Math.max(0, g.scannedQty - g.matchedQty);
      const matchedQty = expectedQty === null ? g.matchedQty : Math.max(0, expectedQty - (missingQty ?? 0));
      const status = articleStatus(expectedQty, missingQty, extraQty);
      const resolveExpectedWeightKg = () =>
        byTrip
          ? g.hasExactPlan && g.exactPlannedQty === expectedQty
            ? roundKg(g.plannedWeightKg)
            : null
          : roundKg(g.loadedWeightKg);
      return {
        articleCode: g.articleCode,
        productName: g.productName,
        expectedQty,
        scannedQty: g.scannedQty,
        matchedQty,
        missingQty,
        extraQty,
        expectedWeightKg: resolveExpectedWeightKg(),
        scannedWeightKg: roundKg(g.scannedWeightKg),
        priorityRank: g.priorityRank,
        status,
      };
    });
  articles.sort(
    (a, b) =>
      (a.priorityRank ?? Number.MAX_SAFE_INTEGER) - (b.priorityRank ?? Number.MAX_SAFE_INTEGER) ||
      a.articleCode.localeCompare(b.articleCode)
  );

  // For a trip with no plan, the loaded article types are still useful
  // context, but they are not a claimed truck-by-truck allocation.
  const expectedBalesCount = !byTrip
    ? loadedMap.size
    : !hasTripPlan
      ? null
      : articles.reduce((sum, g) => sum + (g.expectedQty ?? 0), 0);
  const allPlannedWeightsKnown =
    byTrip &&
    hasTripPlan &&
    articles.every((article) => article.expectedQty === 0 || article.expectedWeightKg !== null);
  const expectedWeightKg = !byTrip
    ? roundKg([...loadedMap.values()].reduce((sum, b) => sum + weight(b.weightKg), 0))
    : allPlannedWeightsKnown
      ? roundKg(articles.reduce((sum, article) => sum + (article.expectedWeightKg ?? 0), 0))
      : null;

  const verifiedBales = scopedByBale.size;
  const verifiedWeightKg = roundKg([...scopedByBale.values()].reduce((sum, b) => sum + weight(b.weightKg), 0));
  const matchedBales = !byTrip
    ? [...scopedByBale.keys()].filter((id) => loadedMap.has(id)).length
    : !hasTripPlan
      ? [...scopedByBale.keys()].filter((id) => loadedMap.has(id)).length
      : articles.reduce((sum, row) => sum + row.matchedQty, 0);
  const missingQtyTotal =
    expectedBalesCount === null ? null : articles.reduce((sum, row) => sum + (row.missingQty ?? 0), 0);

  const tripSummaries = trips.map((d) => {
    const tripScans = scans.filter((scan) => scan.dispatchId === d.id);
    return {
      ...d,
      scannedBales: new Set(tripScans.map((scan) => scan.baleId)).size,
      scannedWeightKg: roundKg(tripScans.reduce((sum, scan) => sum + weight(scan.weightKg), 0)),
    };
  });
  const byReference = (a: ComparisonBaleFinding, b: ComparisonBaleFinding) =>
    a.articleCode.localeCompare(b.articleCode) || a.baleReference.localeCompare(b.baleReference);
  missingBales.sort(byReference);
  unexpectedBales.sort(byReference);
  crossTripBales.sort(byReference);
  duplicateBales.sort(byReference);
  const resolveSummary = () => ({
    loadedBales: loadedMap.size,
    loadedWeightKg: roundKg([...loadedMap.values()].reduce((sum, b) => sum + weight(b.weightKg), 0)),
    expectedBales: expectedBalesCount,
    expectedWeightKg,
    weightDifferenceKg: expectedWeightKg === null ? null : roundKg(expectedWeightKg - verifiedWeightKg),
    verifiedBales,
    verifiedWeightKg,
    matchedBales,
    missingBales: missingQtyTotal,
    unexpectedBales: unexpectedBales.length,
    exactMissingBales: missingBales.length,
    crossTripMisplacedBales: crossTripBales.length,
    duplicateBales: duplicateBales.length,
    progressPercent:
      expectedBalesCount === null
        ? null
        : expectedBalesCount === 0
          ? verifiedBales === 0
            ? 100
            : 0
          : Math.min(100, Math.round((100 * matchedBales) / expectedBalesCount)),
  });
  return {
    scope: byTrip ? "trip" : "overall",
    dispatch: trip,
    planSource,
    hasTripPlan,
    summary: resolveSummary(),
    articles,
    missingBales,
    unexpectedBales,
    crossTripBales,
    duplicateBales,
    trips: tripSummaries,
  };
}

function accumulateExpectedBales(
  byTrip: boolean,
  scopedPlannedBales: ComparisonExpectedBale[],
  loadedMap: Map<number, ComparisonBale>,
  group: (code: string, name?: string) => Accumulator,
  scopedPlannedArticles: ComparisonExpectedArticle[]
) {
  if (byTrip) {
    for (const expected of scopedPlannedBales) {
      const b = loadedMap.get(expected.baleId) ?? expected;
      const g = group(b.articleCode, b.productName);
      g.plannedQty = (g.plannedQty ?? 0) + 1;
      g.plannedWeightKg += weight(b.weightKg);
      g.exactPlannedQty += 1;
      g.hasExactPlan = true;
    }
    // Priority article quantities supersede exact counts for article totals.
    // Exact bale allocations remain authoritative for missing-reference lists.
    for (const expected of scopedPlannedArticles) {
      const g = group(expected.articleCode, expected.productName);
      g.plannedQty = Math.max(0, expected.expectedQty);
      g.priorityRank = expected.priorityRank;
    }
  }
}

function accumulateActualBales(
  loadedMap: Map<number, ComparisonBale>,
  group: (code: string, name?: string) => Accumulator,
  scopedByBale: Map<number, ComparisonScan>
) {
  for (const bale of loadedMap.values()) {
    const g = group(bale.articleCode, bale.productName);
    g.loadedQty += 1;
    g.loadedWeightKg += weight(bale.weightKg);
  }
  for (const scan of scopedByBale.values()) {
    const b = loadedMap.get(scan.baleId) ?? scan;
    const g = group(b.articleCode, b.productName);
    g.scannedQty += 1;
    g.scannedWeightKg += weight(scan.weightKg);
    if (loadedMap.has(scan.baleId)) g.matchedQty += 1;
  }
}

type Accumulator = {
  articleCode: string;
  productName: string;
  loadedQty: number;
  loadedWeightKg: number;
  scannedQty: number;
  scannedWeightKg: number;
  matchedQty: number;
  plannedQty: number | null;
  plannedWeightKg: number;
  exactPlannedQty: number;
  hasExactPlan: boolean;
  priorityRank: number | null;
};
