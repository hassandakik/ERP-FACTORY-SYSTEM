/**
 * documentStatus (server/services/accounting/perpetualInventory/
 * erpInventoryAccountingAuditHelpers.ts) classifies one stock source document
 * for the ERP inventory accounting audit.
 *
 * Pinned: before cutover a document needs no perpetual journal (and a live
 * linked journal is flagged for review); after cutover a missing journal is
 * "missing" only when the source has a measurable cost, a sale with stock lines
 * and no COGS journal is reviewed, a journal on another date is a date
 * mismatch, posted and expected values more than 0.01 apart are a cost
 * mismatch, a journal without an inventory control line is reviewed, and money
 * is reported rounded half-up to two decimals.
 */
import { describe, expect, it } from "vitest";

import {
  documentStatus,
  fixed,
  number,
  type SourceRow,
} from "../server/services/accounting/perpetualInventory/erpInventoryAccountingAuditHelpers";

function row(overrides: Partial<SourceRow> = {}): SourceRow {
  return {
    id: 41,
    doc: "SI-41",
    dated: "2026-05-01",
    expected: "125.50",
    journal_number: "JV-9",
    journal_id: 9,
    journal_date: "2026-05-01",
    posted: "125.50",
    lines: 2,
    ...overrides,
  };
}

describe("ERP inventory audit documentStatus", () => {
  it("treats pre-cutover documents as periodic and reviews a live linked journal", () => {
    const periodic = documentStatus(row({ journal_id: null, journal_number: "" }), "purchase_order", false);
    expect(periodic).toMatchObject({ status: "expected_periodic", linkedJournalId: null, kind: "purchase_order" });
    const linked = documentStatus(row(), "offload", false);
    expect(linked.status).toBe("review");
    expect(linked.note).toMatch(/pre-cutover/);
    expect(linked.linkedJournalId).toBe(9);
  });

  it("separates a missing journal from sources with nothing measurable", () => {
    const unlinked = { journal_id: null, journal_number: "", journal_date: null, posted: null };
    const saleWithLines = documentStatus(row({ ...unlinked, expected: "0" }), "sale", true);
    expect(saleWithLines.status).toBe("review");
    expect(saleWithLines.note).toMatch(/no linked COGS journal/);

    // A sale with no stock lines (null count) is judged on its cost like any other source.
    expect(documentStatus(row({ ...unlinked, lines: null }), "sale", true).status).toBe("missing");
    expect(documentStatus(row({ ...unlinked, expected: null }), "transfer", true)).toMatchObject({
      status: "review",
      expectedStockMovement: null,
      postedStockMovement: null,
    });
    expect(documentStatus(row({ ...unlinked, expected: "0.00" }), "credit_debit_note", true).note).toMatch(
      /No measurable cost/
    );
    expect(documentStatus(row({ ...unlinked, lines: 0 }), "inventory_movement", true)).toMatchObject({
      status: "missing",
      note: "Expected linked journal is missing",
    });
  });

  it("flags a linked journal dated differently from its source", () => {
    const result = documentStatus(row({ journal_date: "2026-05-02" }), "purchase_order", true);
    expect(result).toMatchObject({ status: "date_mismatch", linkedJournalDate: "2026-05-02" });
  });

  it("allows one cent of rounding but flags a larger cost difference", () => {
    expect(documentStatus(row({ posted: "125.49" }), "offload", true).status).toBe("posted");
    const mismatch = documentStatus(row({ posted: "125.48" }), "offload", true);
    expect(mismatch).toMatchObject({
      status: "cost_mismatch",
      expectedStockMovement: "125.50",
      postedStockMovement: "125.48",
    });
  });

  it("reviews a journal without an inventory control line unless nothing was expected", () => {
    const noControl = documentStatus(row({ posted: null }), "transfer", true);
    expect(noControl.status).toBe("review");
    expect(noControl.note).toMatch(/no matching inventory\/GIT control line/);
    expect(documentStatus(row({ posted: null, expected: "0" }), "transfer", true).status).toBe("posted");
    expect(documentStatus(row({ posted: null, expected: null }), "transfer", true).status).toBe("posted");
    // Posted with no stored expectation is accepted as posted.
    expect(documentStatus(row({ expected: null }), "sale", true)).toMatchObject({
      status: "posted",
      expectedStockMovement: null,
      postedStockMovement: "125.50",
    });
  });

  it("reports string ids and half-up two-decimal money", () => {
    const result = documentStatus(
      row({ id: "uuid-7", doc: "CN-7", expected: "10.005", posted: "10.005" }),
      "credit_debit_note",
      true
    );
    expect(result).toMatchObject({
      sourceId: "uuid-7",
      documentNumber: "CN-7",
      linkedJournalNumber: "JV-9",
      expectedStockMovement: "10.01",
      postedStockMovement: "10.01",
      status: "posted",
    });
    expect(number(null).toFixed(2)).toBe("0.00");
    expect(number(undefined).isZero()).toBe(true);
    expect(fixed(number("-2.345"))).toBe("-2.35");
  });
});
