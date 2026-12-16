import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  execute: vi.fn(),
}));
vi.mock("../server/db", () => ({ db: { execute: harness.execute } }));
import { loadNetPositionFxActivity } from "../server/services/accounting/net-position-fx-activity/netPositionFxActivity";
import { buildFxReportAccounts, hasVisibleFxResult } from "../client/src/components/netposition/fxReportAccounts";
import { defined } from "@shared/defined";

const event = (fields: Record<string, unknown> = {}) => ({
  id: 1,
  date: "2026-11-10",
  recorded_at: "2026-11-10 09:00:00",
  reference: "Voucher-10",
  description: "EUR payment",
  currency: "EUR",
  native_amount: "-100.00",
  usd_amount: "-112.00",
  rate: "1.12",
  voucher_id: 810,
  source_key: "ledger:15",
  ...fields,
});

describe("Net Position FX activity history (read-only evidence)", () => {
  beforeEach(() => harness.execute.mockReset());

  it("returns dated voucher links and rate changes for the selected ERP company", async () => {
    harness.execute.mockResolvedValueOnce({ rows: [event()] }).mockResolvedValueOnce({
      rows: [
        event({
          id: 3,
          date: "2026-11-11",
          reference: "EUR → USD",
          description: "Saved accounting FX rate",
          currency: "EUR",
          native_amount: null,
          usd_amount: null,
          rate: "1.12",
          voucher_id: null,
          source_key: null,
        }),
      ],
    });
    const result = await loadNetPositionFxActivity({ companyId: 17, factory: false });
    expect(result.companyId).toBe(17);
    expect(result.entries).toHaveLength(2);
    expect(result.entries.map((entry) => entry.kind)).toEqual(["rate", "voucher"]);
    expect(result.entries[1]).toMatchObject({
      date: "2026-11-10",
      voucherId: 810,
      sourceKey: "ledger:15",
      currency: "EUR",
      nativeAmount: "-100.00",
    });
    expect(result.notes.join(" ")).toContain("not a posted voucher");
    expect(harness.execute).toHaveBeenCalledTimes(2);
  });

  it("merges Factory voucher, configured FX rates, containers, payments and transfers without posting", async () => {
    harness.execute
      .mockResolvedValueOnce({ rows: [event()] })
      .mockResolvedValueOnce({ rows: [event({ id: 2, voucher_id: null, source_key: null })] })
      .mockResolvedValueOnce({
        rows: [event({ id: 3, reference: "CONTAINER-EUR", voucher_id: null, source_key: "supplier:22" })],
      })
      .mockResolvedValueOnce({
        rows: [event({ id: 4, reference: "Supplier payment #4", voucher_id: null, source_key: "supplier:22" })],
      })
      .mockResolvedValueOnce({
        rows: [event({ id: 5, reference: "Supplier FX transfer #5", voucher_id: null, source_key: "supplier:22" })],
      });
    const result = await loadNetPositionFxActivity({ companyId: 22, factory: true });
    expect(result.entries).toHaveLength(5);
    expect(result.entries.map((entry) => entry.kind).sort()).toEqual([
      "container",
      "rate",
      "supplier_payment",
      "supplier_transfer",
      "voucher",
    ]);
    expect(result.entries.filter((entry) => entry.sourceKey === "supplier:22")).toHaveLength(3);
    expect(harness.execute).toHaveBeenCalledTimes(5);
  });

  it("rejects invalid or inverted filter dates without querying the database", async () => {
    await expect(loadNetPositionFxActivity({ companyId: 1, factory: false, from: "2026-99-35" })).rejects.toThrow(
      "Invalid history date"
    );
    await expect(
      loadNetPositionFxActivity({
        companyId: 1,
        factory: true,
        from: "2026-11-11",
        to: "2026-11-01",
      })
    ).rejects.toThrow("start date must be on or before");
    expect(harness.execute).not.toHaveBeenCalled();
  });

  it("lists evidence accounts independently of the capped history, even without a gain", async () => {
    harness.execute.mockResolvedValueOnce({
      rows: [
        { source_key: "supplier:22", label: "Supplier: A", currencies: ["EUR"] },
        { source_key: "supplier:23", label: "Supplier: B", currencies: ["GBP"] },
      ],
    });
    const result = await loadNetPositionFxActivity({ companyId: 22, factory: true, view: "accounts" });
    expect(result.accounts).toHaveLength(2);
    expect(result.entries).toEqual([]);
    expect(result.truncated).toBe(false);
    expect(harness.execute).toHaveBeenCalledTimes(1);
  });

  it("separates recorded rate history from the transaction history and returns the latest quote", async () => {
    const quote = event({ id: 9, rate: "1.12", reference: "EUR → USD", voucher_id: null, source_key: null });
    harness.execute.mockResolvedValueOnce({ rows: [quote] }).mockResolvedValueOnce({ rows: [quote] });
    const rates = await loadNetPositionFxActivity({ companyId: 22, factory: true, view: "rates" });
    expect(rates.entries.map((row) => row.kind)).toEqual(["rate"]);
    expect(rates.latestRates?.[0]?.rate).toBe("1.12");
    expect(harness.execute).toHaveBeenCalledTimes(2);
    harness.execute.mockReset().mockResolvedValueOnce({ rows: [event()] });
    const transactions = await loadNetPositionFxActivity({ companyId: 22, factory: false, view: "transactions" });
    expect(transactions.entries.map((row) => row.kind)).toEqual(["voucher"]);
    expect(harness.execute).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed view and account filters before querying", async () => {
    await expect(loadNetPositionFxActivity({ companyId: 22, factory: true, view: "unknown" })).rejects.toThrow(
      "Invalid FX history view"
    );
    await expect(
      loadNetPositionFxActivity({ companyId: 22, factory: true, sourceKey: "supplier:1 OR 1=1" })
    ).rejects.toThrow("Invalid FX history account");
    expect(harness.execute).not.toHaveBeenCalled();
  });

  it("combines gains and losses by verified source identity without inventing zero FX", () => {
    const accounts = buildFxReportAccounts(
      { value: 100, breakdown: [{ label: "Supplier: A", usd: 100, sourceKey: "supplier:22" }] },
      { value: 30, breakdown: [{ label: "Account: A", usd: 30, sourceKey: "ledger:22" }] },
      [
        { sourceKey: "supplier:22", label: "Supplier: A", currencies: ["EUR"] },
        { sourceKey: "supplier:23", label: "Supplier: B", currencies: ["GBP"] },
      ]
    );
    expect(accounts).toHaveLength(3);
    expect(accounts.find((a) => a.sourceKey === "supplier:22")).toMatchObject({ gain: 100, loss: null });
    expect(accounts.find((a) => a.sourceKey === "ledger:22")).toMatchObject({ gain: null, loss: 30 });
    expect(accounts.find((a) => a.sourceKey === "supplier:23")).toMatchObject({ gain: null, loss: null });
  });

  it("displays only accounts with a non-zero net FX amount without dropping history evidence", () => {
    const accounts = buildFxReportAccounts(
      {
        value: 120,
        breakdown: [
          { label: "Gain", usd: 100, sourceKey: "supplier:1" },
          { label: "Offset", usd: 20, sourceKey: "ledger:3" },
          { label: "Zero", usd: 0, sourceKey: "ledger:4" },
        ],
      },
      {
        value: 50,
        breakdown: [
          { label: "Loss", usd: 30, sourceKey: "ledger:2" },
          { label: "Offset", usd: 20, sourceKey: "ledger:3" },
        ],
      },
      [{ sourceKey: "ledger:5", label: "Evidence only", currencies: ["EUR"] }]
    );
    expect(accounts).toHaveLength(5);
    expect(accounts.filter(hasVisibleFxResult).map((a) => a.sourceKey)).toEqual(["supplier:1", "ledger:2"]);
    const gain = defined(
      accounts.find((a) => a.sourceKey === "supplier:1"),
      "gain"
    );
    expect(hasVisibleFxResult({ ...gain, gain: 0.004 })).toBe(false);
    expect(hasVisibleFxResult({ ...gain, gain: 0.01 })).toBe(true);
    expect(hasVisibleFxResult({ ...gain, gain: null, loss: 0.01 })).toBe(true);
    expect(accounts.find((a) => a.sourceKey === "ledger:5")).toMatchObject({ gain: null, loss: null });
  });

  it("marks an excessive history read as truncated rather than hiding omitted rows", async () => {
    const many = Array.from({ length: 201 }, (_, index) => event({ id: index + 1 }));
    harness.execute.mockResolvedValueOnce({ rows: many }).mockResolvedValueOnce({ rows: [] });
    const result = await loadNetPositionFxActivity({ companyId: 1, factory: false });
    expect(result.truncated).toBe(true);
    expect(result.entries).toHaveLength(200);
  });
});
