import type { Express } from "express";
import { registerStaffTrackingReadRoutes } from "./registerStaffTrackingReadRoutes";
import { registerStaffTrackingTargetDefaultsRoute } from "./registerStaffTrackingTargetDefaultsRoute";
import { registerStaffTrackingBulkRoute } from "./registerStaffTrackingBulkRoute";

export function registerFactoryStaffTrackingRoutes(app: Express): void {
  registerStaffTrackingReadRoutes(app);
  registerStaffTrackingTargetDefaultsRoute(app);
  registerStaffTrackingBulkRoute(app);
}
