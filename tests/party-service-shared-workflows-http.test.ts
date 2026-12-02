/**
 * The shared party workflows over HTTP in rolled-back worlds: a customer can
 * only be linked to a ledger of its own company, a supplier code is unique per
 * company and its stock group must be the company's own, and the Factory and
 * Retail customer screens create customers through the audited customer
 * service (a receivable ledger and an audit entry), never a bare insert.
 */
import { describe, expect, it } from "vitest";
import { customerService } from "../server/routes/customers/customerService";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const otherCompany = (w: FactoryWorld) =>
  w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
    [`${w.tag}OT`]
  );
const ledger = (w: FactoryWorld, companyId: number, code: string) =>
  w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, active)
     VALUES ($1, $2::varchar, $2::text, 'Asset', '0', TRUE) RETURNING id`,
    [companyId, `${w.tag}${code}`]
  );

describe("shared party workflows", () => {
  it("links a customer only to a ledger of its own company", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
      const created = await w.agent.post("/api/customers").send({ legalName: `${w.tag} Buyer` });
      expect(created.status, created.text).toBe(201);
      const customerId = created.body.id;
      const foreign = await ledger(w, await otherCompany(w), "FL");

      // Over HTTP the central cross-company guard refuses the foreign id first...
      const refused = await w.agent.patch(`/api/customers/${customerId}`).send({ ledgerAccountId: foreign });
      expect(refused.status).toBe(404);
      // ...and the shared service refuses it on its own (offline apply and other callers).
      await expect(
        customerService.update(
          customerId,
          w.companyId,
          { ledgerAccountId: foreign },
          { userId: w.userId, username: w.username }
        )
      ).rejects.toThrow("Linked ledger account must belong to the customer company");
      const [row] = await w.q(`SELECT ledger_account_id FROM customers WHERE id = $1`, [customerId]);
      expect(row.ledger_account_id).toBe(created.body.ledgerAccountId);

      const own = await ledger(w, w.companyId, "OL");
      await customerService.update(
        customerId,
        w.companyId,
        { ledgerAccountId: own },
        {
          userId: w.userId,
          username: w.username,
        }
      );
      const [linked] = await w.q(`SELECT ledger_account_id FROM customers WHERE id = $1`, [customerId]);
      expect(linked.ledger_account_id).toBe(own);
    }));

  it("keeps supplier codes unique per company and stock groups company owned", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
      const supplier = (code: string, companyId = w.companyId) =>
        w.one(
          `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2::varchar, $2::text, '') RETURNING id`,
          [companyId, `${w.tag}${code}`]
        );
      const first = await supplier("S1");
      await supplier("S2");
      const other = await otherCompany(w);
      await supplier("ELSEWHERE", other);
      const foreignGroup = await w.one(
        `INSERT INTO stock_groups (company_id, code, name) VALUES ($1, $2, 'Foreign group') RETURNING id`,
        [other, `${w.tag}FG`]
      );

      const duplicate = await w.agent.patch(`/api/suppliers/${first}`).send({ code: `${w.tag}S2` });
      expect(duplicate.body.message).toBe("Supplier code already exists in this company");
      const group = await w.agent.patch(`/api/suppliers/${first}`).send({ stockGroupId: foreignGroup });
      expect(group.body.message).toBe("Stock group not found");
      // A code used only by another company is free here.
      const elsewhere = await w.agent.patch(`/api/suppliers/${first}`).send({ code: `${w.tag}ELSEWHERE` });
      expect(elsewhere.status, elsewhere.text).toBe(200);
      const [row] = await w.q(`SELECT code, stock_group_id FROM suppliers WHERE id = $1`, [first]);
      expect(row).toEqual({ code: `${w.tag}ELSEWHERE`, stock_group_id: null });
    }));

  it("creates Factory and Retail customers through the audited customer service", () =>
    withFactoryWorld(async (w) => {
      const factory = await w.agent.post("/api/factory/customers").send({ legalName: `${w.tag} Factory Buyer` });
      expect(factory.status, factory.text).toBeLessThan(300);
      await w.q(`UPDATE companies SET company_type = 'retail' WHERE id = $1`, [w.companyId]);
      const retail = await w.agent.post("/api/pos/retail/customers").send({ legalName: `${w.tag} Retail Buyer` });
      expect(retail.status, retail.text).toBeLessThan(300);

      for (const name of [`${w.tag} Factory Buyer`, `${w.tag} Retail Buyer`]) {
        const [customer] = await w.q(
          `SELECT c.id, c.ledger_account_id, la.company_id AS ledger_company
             FROM customers c LEFT JOIN ledger_accounts la ON la.id = c.ledger_account_id
            WHERE c.company_id = $1 AND c.legal_name = $2`,
          [w.companyId, name]
        );
        expect(customer?.ledger_account_id, name).not.toBeNull();
        expect(customer.ledger_company, name).toBe(w.companyId);
        const audits = await w.q(
          `SELECT 1 FROM audit_log WHERE company_id = $1 AND table_name = 'customers' AND action = 'create' AND record_id = $2`,
          [w.companyId, customer.id]
        );
        expect(audits.length, name).toBeGreaterThan(0);
      }
    }));
});
