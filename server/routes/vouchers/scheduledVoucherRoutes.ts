import type { Express } from "express";
import { registerRecurringJournalRoutes } from "./recurringJournalRoutes";
import { registerSplitVoucherRoutes } from "./splitVoucherRoutes";

export function registerScheduledVoucherRoutes(app: Express) {
  registerRecurringJournalRoutes(app);
  registerSplitVoucherRoutes(app);
}
