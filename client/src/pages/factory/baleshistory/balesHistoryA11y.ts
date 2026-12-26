/**
 * Accessible names for the Bales history toolbar and table controls, spread
 * together with each control's test id so the components keep their length.
 */
import { labelled } from "../shared/factoryA11yProps";
import { factoryStockText } from "@/i18n/catalog/factory-stock";

export const PREV_DATE_BUTTON = { "data-testid": "button-prev-date" };
export const NEXT_DATE_BUTTON = { "data-testid": "button-next-date" };
export const DATE_FILTER_INPUT = {
  get "aria-label"() {
    return factoryStockText("factory-stock.date");
  },
  "data-testid": "input-date-filter",
};
export const STATUS_FILTER_TRIGGER = {
  get "aria-label"() {
    return factoryStockText("factory-stock.status");
  },
  "data-testid": "select-status-filter",
};
export const BULK_STATUS_TRIGGER = {
  get "aria-label"() {
    return factoryStockText("factory-stock.status");
  },
  "data-testid": "select-bulk-status",
};
export const REIMPORT_FILE_INPUT = {
  get "aria-label"() {
    return factoryStockText("factory-stock.reimportBales");
  },
  "data-testid": "input-reimport-bales",
};
export const NAMES_FILE_INPUT = {
  get "aria-label"() {
    return factoryStockText("factory-stock.importNames");
  },
  "data-testid": "input-import-bale-names",
};

export const groupCheckboxProps = (key: string) =>
  labelled(factoryStockText("factory-stock.select2"), `checkbox-group-${key}`);
export const baleCheckboxProps = (id: number) =>
  labelled(factoryStockText("factory-stock.select2"), `checkbox-bale-${id}`);
export const saveNameProps = (id: number) => labelled(factoryStockText("factory-stock.save"), `button-save-name-${id}`);
export const cancelNameProps = (id: number) =>
  labelled(factoryStockText("factory-stock.cancel"), `button-cancel-name-${id}`);
export const baleStatusProps = (id: number) =>
  labelled(factoryStockText("factory-stock.status"), `select-status-${id}`);
export const reprintProps = (id: number) => labelled(factoryStockText("factory-stock.reprint"), `button-reprint-${id}`);
export const deleteProps = (id: number) => labelled(factoryStockText("factory-stock.delete"), `button-delete-${id}`);
export const EXPORT_FROM_INPUT = {
  get "aria-label"() {
    return factoryStockText("factory-stock.fromDate");
  },
  "data-testid": "input-export-from",
};
export const EXPORT_TO_INPUT = {
  get "aria-label"() {
    return factoryStockText("factory-stock.toDate");
  },
  "data-testid": "input-export-to",
};
