/**
 * Accessible names for the Bales history toolbar and table controls, spread
 * together with each control's test id so the components keep their length.
 */
import { labelled } from "../shared/factoryA11yProps";

export const PREV_DATE_BUTTON = labelled("Previous day", "button-prev-date");
export const NEXT_DATE_BUTTON = labelled("Next day", "button-next-date");
export const DATE_FILTER_INPUT = labelled("Date", "input-date-filter");
export const STATUS_FILTER_TRIGGER = labelled("Status", "select-status-filter");
export const BULK_STATUS_TRIGGER = labelled("Status", "select-bulk-status");
export const REIMPORT_FILE_INPUT = labelled("Reimport Bales", "input-reimport-bales");
export const NAMES_FILE_INPUT = labelled("Import Names", "input-import-bale-names");

export const groupCheckboxProps = (key: string) => labelled("Select", `checkbox-group-${key}`);
export const baleCheckboxProps = (id: number) => labelled("Select", `checkbox-bale-${id}`);
export const saveNameProps = (id: number) => labelled("Save", `button-save-name-${id}`);
export const cancelNameProps = (id: number) => labelled("Cancel", `button-cancel-name-${id}`);
export const baleStatusProps = (id: number) => labelled("Status", `select-status-${id}`);
export const reprintProps = (id: number) => labelled("Reprint", `button-reprint-${id}`);
export const deleteProps = (id: number) => labelled("Delete", `button-delete-${id}`);
export const EXPORT_FROM_INPUT = labelled("From Date", "input-export-from");
export const EXPORT_TO_INPUT = labelled("To Date", "input-export-to");
