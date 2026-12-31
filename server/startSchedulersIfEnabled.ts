// Extracted from ./index.ts
import { pcLocalReadOnly } from "./offline/pcLocal/localReadOnlyGuard";
import { readFactoryEdgeConfiguration, shouldStartEdgeBackgroundJobs } from "./edge/edgeRuntimePolicy.mjs";
import { startScheduler } from "./services/scheduler";
import { startPcSyncCleanup } from "./services/scheduler/pcSyncCleanup";
import { startAiConnectorCleanup } from "./services/scheduler/aiConnectorCleanup";
import { logger } from "./lib/logger";

export function startSchedulersIfEnabled() {
  if (
    process.env.ENABLE_SCHEDULERS !== "false" &&
    !pcLocalReadOnly() &&
    shouldStartEdgeBackgroundJobs(readFactoryEdgeConfiguration())
  ) {
    startScheduler();
    startPcSyncCleanup();
    startAiConnectorCleanup();
    logger.info("[Schedulers] Started (ENABLE_SCHEDULERS != false)");
  } else {
    logger.info("[Schedulers] Disabled via ENABLE_SCHEDULERS=false");
  }
}
