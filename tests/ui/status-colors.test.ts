/**
 * One colour language for voucher types and statuses (lib/statusColors.ts).
 * Pages that used to keep their own maps now resolve through it, so the same
 * voucher type has the same colour on every screen.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  STATUS_TONE_COLOR,
  statusPillClass,
  tonePillClass,
  voucherTypePillClass,
  voucherTypeSolidClass,
  voucherTypeTone,
} from "@/lib/statusColors";
import { getVoucherTypeBadge } from "@/lib/voucherTypeBadge";
import { getFactoryTxTypeBadge } from "@/pages/factory/daybook/daybookUtils";
import { voucherBadgeClass } from "@/pages/agents/AgentStatementPanelTypes";
import { STATUS_COLORS as RANGE_SHEET_STATUS_COLORS } from "@/pages/factory/factoryattendance/utilsBuildRangeSheetHelpers";
import { STATUS_COLORS as TAB_STATUS_COLORS } from "@/pages/factory/payroll-hub/useFactoryEmployeeAttendanceTabState";

describe("voucher type colours", () => {
  it.each([
    ["Payment", "red"],
    ["Receipt", "green"],
    ["Journal", "blue"],
    ["Sales", "purple"],
    ["Invoice", "purple"],
    ["Purchase", "violet"],
    ["Contra", "orange"],
    ["Stock Transfer", "teal"],
    ["Credit Note", "pink"],
    ["Debit Note", "rose"],
  ])("%s is %s", (type, tone) => {
    expect(voucherTypeTone(type)).toBe(tone);
  });

  it("resolves every spelling of a type to the same colour", () => {
    for (const spelling of ["Stock Transfer", "StockTransfer", "STOCK_TRANSFER", "stock-transfer"]) {
      expect(voucherTypeTone(spelling)).toBe("teal");
    }
    expect(voucherTypeTone("PAYMENT")).toBe("red");
  });

  it("falls back to a neutral pill, or the caller's fallback, for unknown types", () => {
    expect(voucherTypeTone("Something Else")).toBeNull();
    expect(voucherTypePillClass("Something Else")).toBe(tonePillClass("neutral"));
    expect(voucherTypePillClass(undefined, "")).toBe("");
    expect(voucherTypeSolidClass("Payment")).toBe("bg-tone-red");
    expect(voucherTypeSolidClass("Unknown")).toBeNull();
  });

  it("gives a Payment the same colour on the daybook, factory daybook and agent statement", () => {
    const expected = tonePillClass("red");
    expect(getVoucherTypeBadge("Payment").className).toBe(expected);
    expect(getFactoryTxTypeBadge("PAYMENT").className).toBe(expected);
    expect(voucherBadgeClass("Payment")).toBe(expected);
    expect(getFactoryTxTypeBadge("JOURNAL").className).toBe(getVoucherTypeBadge("Journal").className);
  });
});

describe("status colours", () => {
  it("maps each status meaning to one hue", () => {
    expect(STATUS_TONE_COLOR).toEqual({
      success: "emerald",
      warning: "amber",
      danger: "red",
      info: "sky",
      accent: "violet",
      neutral: "neutral",
    });
    expect(statusPillClass("danger")).toBe(tonePillClass("red"));
  });

  it("colours attendance statuses the same on the range sheet and the attendance tab", () => {
    expect(TAB_STATUS_COLORS).toEqual(RANGE_SHEET_STATUS_COLORS);
    expect(RANGE_SHEET_STATUS_COLORS.Present).toBe(statusPillClass("success"));
    expect(RANGE_SHEET_STATUS_COLORS.Absent).toBe(statusPillClass("danger"));
  });
});

describe("migrated pages keep no local voucher-type colour map", () => {
  const root = path.resolve(__dirname, "../../client/src");
  it.each([
    "pages/agents/AgentStatementPanelTypes.ts",
    "pages/transactionjournal/utils.tsx",
    "pages/parties-hub/useCompanyCustomersState.tsx",
    "pages/suppliers/supplierDisplay.ts",
    "pages/ledger-vouchers/LedgerVouchersHelpers.ts",
    "pages/voucher-detail/VoucherDetailParts.tsx",
  ])("%s", (file) => {
    const source = readFileSync(path.join(root, file), "utf8");
    expect(source).not.toMatch(/\bPayment:\s*"bg-/);
    expect(source).not.toMatch(/\bJournal:\s*"bg-/);
  });
});
