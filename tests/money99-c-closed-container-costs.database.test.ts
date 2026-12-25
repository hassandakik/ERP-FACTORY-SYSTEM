/** Correcting the price and the landing charges of a container whose month is closed: refusals, and the journals once stock is on the books. */
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { correctClosedContainerLineTx } from "../server/services/containers/closedContainerLineCorrection";
import { correctClosedOffloadCostTx } from "../server/services/containers/closedOffloadCostCorrection";
import { closeBooks } from "./helpers/dispatchFlowFixture";
import { DAY, receivedBales, type ReceivedBales } from "./helpers/money99CContainer";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

type Prepare = (w: FactoryWorld, b: ReceivedBales) => Promise<unknown>;

const correction = (w: FactoryWorld, b: ReceivedBales) => ({
  companyId: w.companyId,
  expectedRevision: 0,
  reason: "Supplier invoice confirmed",
  actor: { role: "Admin", userId: w.userId, username: w.username },
  allocations: b.held > 0 ? [{ stockItemId: b.item, locationId: w.locationId, quantity: String(b.held) }] : [],
});
const correctLine = (w: FactoryWorld, b: ReceivedBales, newRate = "65") =>
  db.transaction((tx) => correctClosedContainerLineTx(tx, { ...correction(w, b), poLineId: b.lineId, newRate }));
const correctCharge = (w: FactoryWorld, b: ReceivedBales, newAmount = "150") =>
  db.transaction((tx) =>
    correctClosedOffloadCostTx(tx, { ...correction(w, b), offloadId: b.offloadId, voucherId: b.charge, newAmount })
  );
const posted = async (w: FactoryWorld) =>
  (await w.q("SELECT revision FROM erp_management_source_revisions WHERE company_id=$1", [w.companyId])).length;

function refusesWith(correct: typeof correctLine | typeof correctCharge, options?: { returned: number }) {
  return (_label: string, prepare: Prepare, message: string) =>
    withFactoryWorld(async (w) => {
      const b = await receivedBales(w, options);
      await prepare(w, b);
      await closeBooks(w, "2026-01-31");
      const stock = await b.stock();
      await expect(correct(w, b)).rejects.toThrow(message);
      expect(await posted(w)).toBe(0);
      expect(await b.stock()).toEqual(stock);
    });
}

describe("the purchase price of a received line", () => {
  it.each<[string, Prepare, string]>([
    [
      "the company buys through its parent",
      async (w) => {
        const parent = await w.one("INSERT INTO companies(code, name) VALUES($1, 'Parent') RETURNING id", [
          `${w.tag}P`,
        ]);
        await w.q("UPDATE companies SET parent_company_id=$1 WHERE id=$2", [parent, w.companyId]);
      },
      "Subsidiary purchase orders carry a paired parent voucher",
    ],
    [
      "it was bought in the supplier's currency",
      (w, b) => w.q("UPDATE po_line_items SET native_rate=1200, native_line_total=12000 WHERE id=$1", [b.lineId]),
      "Native-currency purchase lines need their approved historical rate",
    ],
    [
      "the container arrived after the closed month",
      (w, b) => w.q("UPDATE containers SET offload_date='2026-02-10' WHERE id=$1", [b.containerId]),
      "Choose a purchase line whose container was offloaded in the closed period",
    ],
    [
      "the offload is suspended",
      (w, b) => w.q("UPDATE container_offloads SET optional=true WHERE id=$1", [b.offloadId]),
      "Exactly one active offload is required",
    ],
    [
      "fewer bales arrived than were ordered",
      (w, b) => w.q("UPDATE container_offload_items SET quantity=9 WHERE id=$1", [b.offloadItemId]),
      "Received quantity differs from the ordered quantity",
    ],
    [
      "the purchase voucher is suspended",
      (w, b) => w.q("UPDATE vouchers SET optional=true WHERE id=$1", [b.purchase]),
      "An unreversed closed-period USD purchase voucher is required",
    ],
    [
      "the goods were charged to another account",
      (w, b) => w.q("UPDATE ledger_accounts SET code='STATIONERY' WHERE id=$1", [b.purchases]),
      "not a verified Purchases and supplier pair",
    ],
  ])("is not corrected when %s", refusesWith(correctLine));

  it.each<[string, Prepare, string]>([
    ["every bale went back to the supplier", async () => 0, "The whole line was returned"],
  ])("is not corrected when %s", refusesWith(correctLine, { returned: 10 }));
});

describe("a landing charge of a received container", () => {
  it.each<[string, Prepare, string]>([
    [
      "the container arrived after the closed month",
      (w, b) => w.q("UPDATE containers SET offload_date='2026-02-10' WHERE id=$1", [b.containerId]),
      "Choose an offload in the closed period",
    ],
    [
      "the container has two offloads",
      (w, b) =>
        b.insert("container_offloads", {
          container_id: b.containerId,
          location_id: w.locationId,
          total_bales: 1,
          additional_cost_per_bale: 0,
          offloaded_at: DAY,
        }),
      "Multiple offloads",
    ],
    [
      "the voucher is not a landing charge of this container",
      (w, b) => w.q("UPDATE vouchers SET voucher_number='DUTY-OTHER-1' WHERE id=$1", [b.charge]),
      "An exact original USD landing charge voucher is required",
    ],
    [
      "part of it was charged to a supplier",
      (w, b) =>
        w.q("UPDATE voucher_entries SET supplier_id=$1 WHERE voucher_id=$2 AND debit_amount>0", [b.supplier, b.charge]),
      "does not have a verified single expense and funding pair",
    ],
    [
      "it was not charged to an expense account",
      (w, b) => w.q("UPDATE ledger_accounts SET account_type='Asset' WHERE id=$1", [b.duty]),
      "Original charge accounts cannot be verified",
    ],
    [
      "the value that entered stock was not kept",
      (w, b) => w.q("UPDATE container_offload_items SET value_moved=NULL WHERE id=$1", [b.offloadItemId]),
      "exact cost evidence are incomplete",
    ],
  ])("is not corrected when %s", refusesWith(correctCharge));
});

describe("corrections after stock moved onto the books", () => {
  /** Net movement per account code (suppliers under SUPPLIER) of the correction's journal. */
  const journal = async (w: FactoryWorld, voucherId: number) =>
    Object.fromEntries(
      (
        await w.q<{ code: string; net: number }>(
          `SELECT COALESCE(a.code,'SUPPLIER') AS code, SUM(e.debit_amount-e.credit_amount)::float8 AS net
             FROM voucher_entries e LEFT JOIN ledger_accounts a ON a.id=e.ledger_account_id
            WHERE e.voucher_id=$1 GROUP BY 1`,
          [voucherId]
        )
      ).map((row) => [row.code, row.net])
    );
  const onTheBooks = async (w: FactoryWorld) => {
    const b = await receivedBales(w, { returned: 2 });
    for (const [code, type] of [
      ["INVENTORY", "Asset"],
      ["COGS", "Expense"],
    ])
      await b.account(code, type);
    await closeBooks(w, "2026-01-31");
    await w.q(
      "INSERT INTO gl_inventory_cutovers(company_id, effective_from, opening_plan) VALUES($1, '2026-02-01', '{}')",
      [w.companyId]
    );
    return b;
  };

  it("a dearer line raises stock for bales on hand and cost of sales for bales sold", () =>
    withFactoryWorld(async (w) => {
      const b = await onTheBooks(w);
      // 5 more on ten bales: two returned, four on hand, four sold.
      const done = await correctLine(w, b);
      expect(done).toMatchObject({ changed: true, periodic: false, returnedDelta: "10.00" });
      if (!("voucherId" in done)) throw new Error("nothing was posted");
      expect(await journal(w, done.voucherId)).toEqual({ SUPPLIER: -40, INVENTORY: 20, COGS: 20 });
      expect(await b.stock()).toEqual({ quantity: 4, value: 300 });
    }));

  it("a dearer landing charge also leaves the returned bales' share as a return variance", () =>
    withFactoryWorld(async (w) => {
      const b = await onTheBooks(w);
      const done = await correctCharge(w, b);
      expect(done).toMatchObject({ changed: true, stockDelta: "20.00", soldDelta: "20.00", returnedDelta: "10.00" });
      if (!("voucherId" in done)) throw new Error("nothing was posted");
      expect(await journal(w, done.voucherId)).toEqual({
        [`${w.tag}CASH`]: -50,
        INVENTORY: 20,
        COGS: 20,
        SUPPLIER_RETURN_COST_VARIANCE: 10,
      });
    }));
});
