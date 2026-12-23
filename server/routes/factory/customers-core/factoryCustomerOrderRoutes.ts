import type { Express } from "express";
import { hidePrivateBookingInfo } from "../customer-orders/bookingInfo";
import { registerOrderCrudRoutes } from "../customer-orders/order-crud/orderCrudRoutes";
import { registerPriorityScanConfigRoutes } from "../customer-orders/priority-scan-config/priorityScanConfigRoutes";
import { registerBaleScanningRoutes } from "../customer-orders/bale-scanning";
import { registerChargeLedgerPrerequisite } from "../customer-orders/chargeLedgerPrerequisite";
import { registerOrderChargesRoutes } from "../customer-orders/order-charges/orderChargesRoutes";
import { registerOrderStatusRoutes } from "../customer-orders/orderStatusRoutes";
import { registerOrderPricingRoutes } from "../customer-orders/order-pricing/orderPricingRoutes";
import { registerOrderDocumentsRoutes } from "../customer-orders/order-documents/orderDocumentsRoutes";
import { registerOrderTrackingRoutes } from "../customer-orders/orderTrackingRoutes";

export function registerFactoryCustomerOrderRoutes(app: Express) {
  // Dispatch routes are registered earlier by factoryRoutes.ts.
  // Priority Scan owns a static /customer-orders/loading-list/priority-scan-configs GET.
  // Register it before the generic /customer-orders/:id GET in CRUD routes so
  // Express never treats "priority-scan-configs" as an order id.
  registerPriorityScanConfigRoutes(app);
  app.use("/api/factory/customer-orders", hidePrivateBookingInfo);
  registerOrderCrudRoutes(app);
  registerBaleScanningRoutes(app);
  registerChargeLedgerPrerequisite(app);
  registerOrderChargesRoutes(app);
  registerOrderStatusRoutes(app);
  registerOrderPricingRoutes(app);
  registerOrderDocumentsRoutes(app);
  registerOrderTrackingRoutes(app);
}
