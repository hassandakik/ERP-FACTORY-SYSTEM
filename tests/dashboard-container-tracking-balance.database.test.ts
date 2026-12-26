/** The agent balance beside the containers on the road counts live vouchers only. */
import { expect, it } from "vitest";
import { rowInserter } from "./helpers/insertRow";
import { ledgerOf, voucherOf } from "./helpers/money99aVoucher";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

it("leaves deleted and optional vouchers out of the agent balance", () =>
  withFactoryWorld(async (w) => {
    const insert = rowInserter(w.one);
    const agent = await ledgerOf(w, `${w.tag}AG`, "Liability", { name: `Agent ${w.tag}` });
    const cash = await ledgerOf(w, `${w.tag}CA`, "Asset", { name: `Till ${w.tag}` });
    const supplier = await insert("suppliers", {
      company_id: w.companyId,
      code: w.tag,
      legal_name: "Euro Textiles",
      email: `${w.tag}@example.test`,
    });
    await insert("containers", {
      company_id: w.companyId,
      supplier_id: supplier,
      container_number: "MSCU1234567",
      import_date: "2026-03-01",
      grand_total: 600,
      status: "OTW",
      number_plate: "ABC 123",
      agent: `Agent ${w.tag}`,
    });
    const pay = (amount: string, over: Record<string, unknown> = {}) =>
      voucherOf(
        w,
        [
          [agent, amount, "0"],
          [cash, "0", amount],
        ],
        over
      );
    await pay("100");
    await pay("40", { optional: true });
    const deleted = await pay("25");
    const balance = async () => {
      const { body } = await w.agent.get("/api/dashboard/container-tracking").expect(200);
      return Number(body.byAgent[`Agent ${w.tag}`].balance);
    };
    expect(await balance()).toBe(125);
    await w.q("UPDATE vouchers SET deleted_at = now() WHERE id = $1", [deleted]);
    expect(await balance()).toBe(100);
  }));
