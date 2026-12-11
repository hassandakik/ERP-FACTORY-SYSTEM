import type { Express } from "express";
import { registerIntercompanyLinkRoutes } from "./triggerIntercompanyNotifications";
import { registerIntercompanyRequestRoutes } from "./registerIntercompanyRequestRoutes";
export { triggerIntercompanyNotifications } from "./triggerIntercompanyNotifications";

export function registerIntercompanyNotificationRoutes(app: Express) {
  registerIntercompanyLinkRoutes(app);
  registerIntercompanyRequestRoutes(app);
}
