/**
 * Accessible names for the Stock Entry cart table and options panel, spread
 * together with each control's test id so the components keep their length.
 * The wording matches the phone card layout of the same cart.
 */
import { labelled } from "../shared/factoryA11yProps";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

type CartLine = { productId: number; product?: { name?: string | null } | null };

export const qtyMinusProps = (item: CartLine) =>
  labelled(
    factoryProductionText("factory-production.decreaseQuantityFor", { name: String(item.product?.name) }),
    `button-qty-minus-${item.productId}`
  );
export const qtyPlusProps = (item: CartLine) =>
  labelled(
    factoryProductionText("factory-production.increaseQuantityFor", { name: String(item.product?.name) }),
    `button-qty-plus-${item.productId}`
  );
export const qtyInputProps = (item: CartLine) =>
  labelled(
    factoryProductionText("factory-production.quantityFor", { name: String(item.product?.name) }),
    `input-qty-${item.productId}`
  );
export const weightInputProps = (item: CartLine) =>
  labelled(
    factoryProductionText("factory-production.kilogramsPerBaleFor", { name: String(item.product?.name) }),
    `input-weight-${item.productId}`
  );
export const workerTriggerProps = (item: CartLine) =>
  labelled(factoryProductionText("factory-production.finalizedBy2"), `select-worker-${item.productId}`);
export const removeItemProps = (item: CartLine) =>
  labelled(factoryProductionText("factory-production.removeItem"), `button-remove-item-${item.productId}`);

export const LOCATION_TRIGGER = {
  get "aria-label"() {
    return factoryProductionText("factory-production.location");
  },
  "data-testid": "select-location",
};
export const WORKER_GROUP_TRIGGER = {
  get "aria-label"() {
    return factoryProductionText("factory-production.workerGroup");
  },
  "data-testid": "select-worker-group",
};
export const CUSTOMER_LOGO_TRIGGER = {
  get "aria-label"() {
    return factoryProductionText("factory-production.customerPrintLogo");
  },
  "data-testid": "select-customer-logo",
};

// Quick Create Product: the dialog's labels already point at these ids.
export const QUICK_CREATE_GRADE_TRIGGER = { id: "quick-create-grade", "data-testid": "select-quick-create-grade" };
export const QUICK_CREATE_CATEGORY_TRIGGER = {
  id: "quick-create-category",
  "data-testid": "select-quick-create-category",
};
export const LOGO_CUSTOMER_TRIGGER = {
  className: "text-sm",
  get "aria-label"() {
    return factoryProductionText("factory-production.customer");
  },
};

// Bale import tab: the visible captions above these controls become their names.
export const IMPORT_LOCATION_TRIGGER = {
  get "aria-label"() {
    return factoryProductionText("factory-production.warehouseLocation");
  },
  "data-testid": "select-import-location",
};
export const IMPORT_FILE_INPUT = {
  type: "file",
  accept: ".xlsx,.csv",
  className: "hidden",
  get "aria-label"() {
    return factoryProductionText("factory-production.uploadExcelFile");
  },
  "data-testid": "input-import-file",
};
