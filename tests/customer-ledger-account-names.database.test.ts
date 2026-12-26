/**
 * Finalizing an order opens the customer's ledger account. Account names are
 * unique in a company, customer names are not, so a second customer with the
 * same name (or one named like any other account) used to be refused.
 */
import { describe, expect, it } from "vitest";

import { loadingWithBales } from "./helpers/dispatchFlowFixture";
import { ledgerOf } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function finalizedAccount(w: FactoryWorld, legalName: string) {
  const { orderId, customerId } = await loadingWithBales(w, ["10.00"], "VERIFIED");
  await w.q(`UPDATE customers SET legal_name = $2 WHERE id = $1`, [customerId, legalName]);
  const reply = await w.agent.post(`/api/factory/customer-orders/${orderId}/finalize`).send({});
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  const [account] = await w.q<{ id: number; name: string; code: string; customer_code: string }>(
    `SELECT a.id, a.name, a.code, c.code AS customer_code
       FROM customers c JOIN ledger_accounts a ON a.id = c.ledger_account_id AND a.company_id = c.company_id
      WHERE c.id = $1`,
    [customerId]
  );
  expect(account.code).toBe(`CUST-${customerId}`);
  return account;
}

describe("the ledger account opened for a customer", () => {
  it("gives two customers with the same name an account each", () =>
    withFactoryWorld(async (w) => {
      const first = await finalizedAccount(w, "Same Name Ltd");
      const second = await finalizedAccount(w, "Same Name Ltd");
      expect(first.name).toBe("Same Name Ltd");
      expect(second.name).toBe(`Same Name Ltd (${second.customer_code})`);
      expect(second.id).not.toBe(first.id);
    }));

  it("leaves another account with the customer's name alone", () =>
    withFactoryWorld(async (w) => {
      const other = await ledgerOf(w, "SHARED", "Liability");
      await w.q(`UPDATE ledger_accounts SET name = 'Shared Trading' WHERE id = $1`, [other]);
      const account = await finalizedAccount(w, "Shared Trading");
      expect(account.id).not.toBe(other);
      expect(account.name).toBe(`Shared Trading (${account.customer_code})`);
    }));
});
