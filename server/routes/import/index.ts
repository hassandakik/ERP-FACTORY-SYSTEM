/**
 * importRoutes route composition.
 *
 * Registration order matches the original single-file module exactly.
 * Express resolves first-match, so reordering these calls can change which
 * handler serves a request - config/route-manifest.json pins the result.
 */
import type { Express } from "express";
import { registerPoImportRoutes } from "./po-import";
import { registerIntercompanyContainerTradingRoutes } from "./intercompany-container-trading";
import { registerIntercompanyPhase3Routes } from "./intercompany-linked-edits";
import { registerLinkedPartialReturnReplayApply } from "./linked-partial-return-replay-apply";
import { registerLinkedPartialReturnReplayPreview } from "./linked-partial-return-replay-preview";
import { registerIntercompanyPhase4Routes } from "./intercompany-payments";
import { registerIntercompanyPhase5Routes } from "./intercompany-receiving";
import { registerImportTemplateRoutes } from "./templates";
import { registerSilentTransferRoutes } from "./silent-transfer";
import { registerSilentProductionRoutes } from "./silent-production";

export function registerImportRoutes(app: Express) {
  registerPoImportRoutes(app);
  registerIntercompanyContainerTradingRoutes(app);
  registerIntercompanyPhase3Routes(app);
  registerLinkedPartialReturnReplayPreview(app);
  registerLinkedPartialReturnReplayApply(app);
  registerIntercompanyPhase4Routes(app);
  registerIntercompanyPhase5Routes(app);
  registerImportTemplateRoutes(app);
  registerSilentTransferRoutes(app);
  registerSilentProductionRoutes(app);
}
