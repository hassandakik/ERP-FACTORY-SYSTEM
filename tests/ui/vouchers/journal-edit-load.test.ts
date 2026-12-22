/**
 * A saved journal's editor waits for its saved lines: until they are in the form it
 * shows a loading state, not the blank new-voucher lines a later reset would replace.
 */
import { describe, expect, it } from "vitest";
import { journalEditLoad } from "@/pages/vouchers/journalform/JournalEntriesGate";
import type { JournalVoucherToEdit } from "@/pages/vouchers/journalform/types";

const journal = (overrides: Partial<JournalVoucherToEdit> = {}): JournalVoucherToEdit => ({
  id: 7,
  voucherType: "Journal",
  voucherDate: "2026-12-01",
  entries: [{ ledgerAccountId: 3, debitAmount: "10", creditAmount: "0", narration: "" }],
  ...overrides,
});

describe("journal edit loading", () => {
  it("shows a new journal at once", () => {
    expect(journalEditLoad(null, undefined, null, false)).toBe("ready");
  });

  it("waits for the voucher, then for its lines to reach the form", () => {
    expect(journalEditLoad(7, undefined, null, false)).toBe("loading");
    expect(journalEditLoad(7, journal(), null, false)).toBe("loading");
    expect(journalEditLoad(7, journal(), 7, false)).toBe("ready");
  });

  it("reports a voucher that could not be loaded instead of offering blank lines", () => {
    expect(journalEditLoad(7, undefined, null, true)).toBe("failed");
  });

  it("does not wait for lines the form never loads", () => {
    expect(journalEditLoad(7, journal({ voucherType: "Payment" }), null, false)).toBe("ready");
    expect(journalEditLoad(7, journal({ entries: [] }), null, false)).toBe("ready");
    const roundingOnly = journal({
      currency: "ZMW",
      entries: [{ transactionCurrency: "USD", narration: "Base currency rounding difference" }],
    });
    expect(journalEditLoad(7, roundingOnly, null, false)).toBe("ready");
  });
});
