import { statusPillClass } from "@/lib/statusColors";
import { factoryStaffText } from "@/i18n/catalog/factory-staff";
/**
 * Pure helpers and lookup tables for the FactoryWorkerDetail page.
 *
 * Extracted from FactoryWorkerDetail.tsx during the Phase 4 god-file split.
 */

export const PAYROLL_STATUS: Record<string, { label: string; className: string }> = {
  DRAFT: {
    get label() {
      return factoryStaffText("factory-staff.draft");
    },
    className: statusPillClass("warning"),
  },
  APPROVED: {
    get label() {
      return factoryStaffText("factory-staff.approved");
    },
    className: statusPillClass("info"),
  },
  PAID: {
    get label() {
      return factoryStaffText("factory-staff.paid");
    },
    className: statusPillClass("success"),
  },
};
