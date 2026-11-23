// Extracted from ./useProductionComparisonModel.ts
import { useMemo } from "react";
import { deriveGrade } from "./utils";
import { buildWorkerSummaryByArticle } from "./components/WorkerSummaryHover";
import type { useProductionComparisonModelPart1 } from "./useProductionComparisonModelPart1";

export function useProductionComparisonModelPart2({
  qA,
  qB,
}: Pick<ReturnType<typeof useProductionComparisonModelPart1>, "qA" | "qB">) {
  const isLoading = qA.isLoading || qB.isLoading;
  const fetchError = qA.error || qB.error;
  const costsHidden = Boolean(qA.data?.costsHidden || qB.data?.costsHidden);

  const { categories, grades } = useMemo(() => {
    const catSet = new Set<string>();
    const gradeSet = new Set<string>();
    for (const row of [...(qA.data?.production.byProduct ?? []), ...(qB.data?.production.byProduct ?? [])]) {
      if (row.categoryName) catSet.add(row.categoryName);
      const g = deriveGrade(row.articleCode);
      if (g !== "—") gradeSet.add(g);
    }
    return { categories: [...catSet].sort(), grades: [...gradeSet].sort() };
  }, [qA.data, qB.data]);

  const workerSummaryByArticle = useMemo(
    () => buildWorkerSummaryByArticle(qA.data?.production.byProduct ?? [], qB.data?.production.byProduct ?? []),
    [qA.data, qB.data]
  );
  return { isLoading, fetchError, costsHidden, categories, grades, workerSummaryByArticle };
}
