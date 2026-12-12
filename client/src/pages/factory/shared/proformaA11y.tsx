/**
 * Accessible names for icon-only buttons, unlabeled inputs and empty table headers
 * on the proforma and location-inventory screens. Kept here so those screens stay small.
 */
import React from "react";
import { TableHead } from "@/components/ui/table";

type HeadProps = { className: string; label: string };
export function SrTh({ className, label }: HeadProps) {
  return (
    <th className={className}>
      <span className="sr-only">{label}</span>
    </th>
  );
}
export function SrTableHead({ className, label }: HeadProps) {
  return (
    <TableHead className={className}>
      <span className="sr-only">{label}</span>
    </TableHead>
  );
}

export const ghostIcon = (label: string) => ({ variant: "ghost", size: "icon", "aria-label": label }) as const;
export const labelledCheck = (checked: boolean, label: string) => ({ checked, "aria-label": label });

export const QTY_INPUT = { "aria-label": "Qty", min: 1 } as const;
export const PRICE_INPUT = { "aria-label": "Price/Bale", step: "0.01" } as const;
export const QUANTITY_INPUT = { type: "number", "aria-label": "Quantity" } as const;
export const PRICE_PER_BALE_INPUT = { type: "number", step: "0.01", "aria-label": "Price per Bale" } as const;
export const EXCEL_FILE_INPUT = { accept: ".xlsx,.xls", "aria-label": "Excel File (.xlsx)" } as const;
export const CUSTOMER_TRIGGER = { "aria-label": "Customer", "data-testid": "select-customer" } as const;
export const REPRINT_BUTTON = { "aria-label": "Reprint", className: "h-7 w-7" } as const;
export const DELETE_BUTTON = { "aria-label": "Delete", className: "h-7 w-7 text-destructive" } as const;
export const V5_ACTIVE_SWITCH = { "aria-label": "Status", "data-testid": "switch-v5-proforma-active" } as const;
export const V5_EDIT_ACTIVE_SWITCH = {
  "aria-label": "Status",
  "data-testid": "switch-edit-v5-proforma-active",
} as const;
export const V5_SEND_TO_LOADING_SWITCH = {
  "aria-label": "Send to Loading",
  "data-testid": "switch-v5-send-to-loading",
} as const;
export const V5_CONTAINER_COUNT_INPUT = { "aria-label": "Containers", className: "h-9 w-20 text-center" } as const;
export const V5_CONTAINER_NAME_INPUT = {
  "aria-label": "Container",
  className: "h-6 text-xs border-0 p-0 w-28 bg-transparent focus-visible:ring-0",
} as const;
export const V5_REMOVE_CONTAINER_BUTTON = {
  "aria-label": "Remove",
  className: "text-muted-foreground/60 hover-elevate rounded-sm",
} as const;
export const CATALOG_TRIGGER = { "aria-label": "Catalog", className: "h-10 rounded-lg" } as const;
