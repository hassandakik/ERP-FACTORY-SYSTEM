// Extracted from ./runOfflinePrep.ts
import { _inProgress, buildPacks, type PrepProgress } from "./offlinePrepBuildPacks";
import { panelsText } from "@/i18n/catalog/panels";

export function beginOfflinePrepRun(companyId: number, onProgress: (p: PrepProgress) => void) {
  if (_inProgress.get(companyId)) {
    // Already running for this company — return a synthetic progress indicating so.
    const inProgressResult: PrepProgress = {
      phase: "preparing",
      currentLabel: panelsText("panels.alreadyInProgressSkipping"),
      totalDatasets: 0,
      completedDatasets: 0,
      failedDatasets: 0,
      percent: 0,
      results: [],
      errors: ["Skipped: preparation already running for this company"],
    };
    onProgress(inProgressResult);
    return { done: true as const, value: inProgressResult satisfies Awaited<Promise<PrepProgress>> };
  }
  _inProgress.set(companyId, true);
  const packs = buildPacks();
  const allDatasets = packs.flatMap((p) => p.datasets.map((d) => ({ ...d, packId: p.id })));
  return { done: false as const, packs, allDatasets };
}
