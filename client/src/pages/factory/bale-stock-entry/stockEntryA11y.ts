/**
 * Accessible names for the Stock Entry cart table and options panel, spread
 * together with each control's test id so the components keep their length.
 * The wording matches the phone card layout of the same cart.
 */
import { labelled } from "../shared/factoryA11yProps";

type CartLine = { productId: number; product?: { name?: string | null } | null };

export const qtyMinusProps = (item: CartLine) =>
  labelled(`Decrease quantity for ${item.product?.name}`, `button-qty-minus-${item.productId}`);
export const qtyPlusProps = (item: CartLine) =>
  labelled(`Increase quantity for ${item.product?.name}`, `button-qty-plus-${item.productId}`);
export const qtyInputProps = (item: CartLine) =>
  labelled(`Quantity for ${item.product?.name}`, `input-qty-${item.productId}`);
export const weightInputProps = (item: CartLine) =>
  labelled(`Kilograms per bale for ${item.product?.name}`, `input-weight-${item.productId}`);
export const workerTriggerProps = (item: CartLine) => labelled("Finalized By", `select-worker-${item.productId}`);
export const removeItemProps = (item: CartLine) => labelled("Remove item", `button-remove-item-${item.productId}`);

export const LOCATION_TRIGGER = labelled("Location", "select-location");
export const WORKER_GROUP_TRIGGER = labelled("Worker Group", "select-worker-group");
export const CUSTOMER_LOGO_TRIGGER = labelled("Customer Print Logo", "select-customer-logo");

// Quick Create Product: the dialog's labels already point at these ids.
export const QUICK_CREATE_GRADE_TRIGGER = { id: "quick-create-grade", "data-testid": "select-quick-create-grade" };
export const QUICK_CREATE_CATEGORY_TRIGGER = {
  id: "quick-create-category",
  "data-testid": "select-quick-create-category",
};
export const LOGO_CUSTOMER_TRIGGER = { className: "text-sm", "aria-label": "Customer" };

// Bale import tab: the visible captions above these controls become their names.
export const IMPORT_LOCATION_TRIGGER = labelled("Warehouse Location", "select-import-location");
export const IMPORT_FILE_INPUT = {
  type: "file",
  accept: ".xlsx,.csv",
  className: "hidden",
  ...labelled("Upload Excel File", "input-import-file"),
};
