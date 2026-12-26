import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { PaymentRow } from "./RentalPaymentsLogModel";
import { propertiesText } from "@/i18n/catalog/properties";

/**
 * Payments Log rules over the complete, company-checked payment history of a
 * rental module. Amount is never a filter option. A header rule counts as a
 * filter: the full-history reconciliation and copy are offered only when no
 * filter of any kind is active.
 */
export const rentalPaymentsLogColumns = defineLoadedTableColumns(
  ["paymentDate", "tenant", "unit", "forMonth", "notes", "daybook"] as const,
  {
    get paymentDate() {
      return propertiesText("properties.date");
    },
    get tenant() {
      return propertiesText("properties.clientName2");
    },
    get unit() {
      return propertiesText("properties.unit");
    },
    get forMonth() {
      return propertiesText("properties.forMonth2");
    },
    get notes() {
      return propertiesText("properties.notes");
    },
    get daybook() {
      return propertiesText("properties.daybook");
    },
  },
  { paymentDate: "date", tenant: "text", unit: "text", forMonth: "text", notes: "text", daybook: "text" },
  {
    paymentDate: (p: PaymentRow) => (p.paymentDate ? String(p.paymentDate).slice(0, 10) : null),
    tenant: (p: PaymentRow) => p.tenantName || null,
    unit: (p: PaymentRow) => p.unitNumber || null,
    forMonth: (p: PaymentRow) => `${p.forYear}-${String(p.forMonth).padStart(2, "0")}`,
    notes: (p: PaymentRow) => p.notes || null,
    daybook: (p: PaymentRow) => (p.voucherId ? "#" + p.voucherId : null),
  }
);
