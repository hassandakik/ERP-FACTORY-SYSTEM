/**
 * Pages that rightly show or post something of a second company, over HTTP
 * while the database session runs as erp_app, the restricted runtime role:
 * transfers, linked containers, a parent's agents and older orders that name a
 * sister company's supplier. A third company's rows stay out of reach.
 */
import { describe, expect, it } from "vitest";

import { runBootHistoricalReconciliation } from "../server/runBootHistoricalReconciliation";
import { loadingWithBales } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ok } from "./helpers/routeReplies";
import { withRolledBackPool } from "./helpers/routedPoolClient";

const asRuntimeRole = (w: FactoryWorld) => w.q("SET LOCAL ROLE erp_app");
const erp = { companyType: "erp" } as const;

async function company(w: FactoryWorld, suffix: string, values: object = {}) {
  const insert = rowInserter(w.one);
  const id = await insert("companies", {
    code: `${w.tag}${suffix}`,
    name: `${w.tag}${suffix}`,
    company_type: "erp",
    base_currency: "USD",
    display_currency: "USD",
    ...values,
  });
  const ledger = (code: string, type: string) =>
    insert("ledger_accounts", {
      company_id: id,
      code: `${w.tag}${code}`,
      name: `${suffix} ${code}`,
      account_type: type,
    });
  return { id, ledger };
}

const join = (w: FactoryWorld, companyId: number) =>
  w.q("INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')", [w.userId, companyId]);

const cashOf = (w: FactoryWorld) =>
  rowInserter(w.one)("ledger_accounts", {
    company_id: w.companyId,
    code: `${w.tag}CASH`,
    name: "Own cash",
    account_type: "Cash",
  });

describe("pages that span companies, as the restricted runtime role", () => {
  it("posts, lists and reverses a transfer to another of the user's companies", () =>
    withFactoryWorld(async (w) => {
      const other = await company(w, "B");
      await join(w, other.id);
      const accounts = { own: await cashOf(w), other: await other.ledger("CASHB", "Cash") };
      await asRuntimeRole(w);

      const listed: { id: number }[] = await ok(w, "get", `/api/company-accounts/${other.id}`);
      expect(listed.map((row) => row.id)).toContain(accounts.other);

      const created = await w.agent.post("/api/simple-company-transfer").send({
        fromCompanyId: w.companyId,
        toCompanyId: other.id,
        fromLedgerAccountId: accounts.own,
        toLedgerAccountId: accounts.other,
        amount: "150.00",
        transferDate: "2026-03-02",
        clientRequestId: `${w.tag}-req`,
      });
      expect(created.status, created.text).toBe(201);
      const transfers = await ok(w, "get", "/api/simple-company-transfers");
      expect(JSON.stringify(transfers)).toContain("B CASHB");
      const removed = await w.agent.delete(`/api/simple-company-transfer/${created.body.id}`);
      expect(removed.status, removed.text).toBe(200);
    }, erp));

  it("refuses a transfer to a company the user does not belong to", () =>
    withFactoryWorld(async (w) => {
      const foreign = await company(w, "F");
      const accounts = { own: await cashOf(w), other: await foreign.ledger("CASHF", "Cash") };
      await asRuntimeRole(w);
      const refused = await w.agent.post("/api/simple-company-transfer").send({
        fromCompanyId: w.companyId,
        toCompanyId: foreign.id,
        fromLedgerAccountId: accounts.own,
        toLedgerAccountId: accounts.other,
        amount: "150.00",
        transferDate: "2026-03-02",
        clientRequestId: `${w.tag}-no`,
      });
      expect(refused.status).toBe(403);
      expect((await w.agent.get(`/api/company-accounts/${foreign.id}`)).status).toBe(403);
    }, erp));

  it("never takes a healthy transfer for a broken one in the balance repair", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const own = await cashOf(w);
      /** A posted transfer to a company, optionally with an empty voucher on the far side. */
      const transferTo = async (other: Awaited<ReturnType<typeof company>>, tag: string, empty = false) => {
        const far = await other.ledger(`${tag}CASH`, "Cash");
        const voucher = async (companyId: number, ledgerId: number, side: string, withLines: boolean) => {
          const id = await insert("vouchers", {
            company_id: companyId,
            voucher_number: `${w.tag}-${tag}${side}`,
            voucher_type: "Journal",
            voucher_date: "2026-03-01",
            total_amount: "10",
          });
          for (const [debit, credit] of withLines
            ? [
                ["10", "0"],
                ["0", "10"],
              ]
            : []) {
            await w.q(
              "INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount) VALUES ($1, $2, $3, $4)",
              [id, ledgerId, debit, credit]
            );
          }
          return id;
        };
        return insert("inter_company_transfers", {
          transfer_type: "simple",
          from_company_id: w.companyId,
          to_company_id: other.id,
          transfer_date: "2026-03-01",
          amount: "10",
          from_ledger_account_id: own,
          to_ledger_account_id: far,
          from_voucher_id: await voucher(w.companyId, own, "F", true),
          to_voucher_id: await voucher(other.id, far, "T", !empty),
        });
      };
      const mine = await company(w, "B");
      await join(w, mine.id);
      const healthy = await transferTo(mine, "H");
      const broken = await transferTo(mine, "E", true);
      // Not the user's company: its voucher cannot be read, so the transfer cannot be judged.
      const hidden = await transferTo(await company(w, "F"), "X", true);
      await asRuntimeRole(w);

      const scan = await ok(w, "get", "/api/admin/repair-balances/scan");
      expect(scan.orphanedTransfers.map((row: { transferId: number }) => row.transferId)).toEqual([broken]);
      const applied = await w.agent.post("/api/admin/repair-balances/apply").send({});
      expect(applied.status, applied.text).toBe(200);
      await w.q("RESET ROLE");
      const left = await w.q("SELECT id FROM inter_company_transfers WHERE id = ANY($1) ORDER BY id", [
        [healthy, broken, hidden],
      ]);
      expect(left.map((row) => Number(row.id))).toEqual([healthy, hidden]);
    }, erp));

  it("lists the parent company's agents, and no unrelated company's", () =>
    withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const parent = await company(w, "P");
        const stranger = await company(w, "S");
        await w.q("UPDATE companies SET parent_company_id = $1 WHERE id = $2", [parent.id, w.companyId]);
        for (const [owner, name] of [
          [parent, "Parent agent"],
          [stranger, "Stranger agent"],
        ] as const) {
          const ledger = await owner.ledger(name.slice(0, 3), "Liability");
          await insert("agent_accounts", {
            company_id: owner.id,
            account_name: name,
            account_type: "ledger",
            account_id: `ledger-${ledger}`,
          });
        }
        await asRuntimeRole(w);
        const agents: { account_name: string }[] = await ok(w, "get", "/api/sp/parent-agents");
        expect(agents.map((row) => row.account_name)).toEqual(["Parent agent"]);
      },
      { companyType: "supplier_partner" }
    ));

  it("names a sister company's supplier on the order that uses it, and hides its other suppliers", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const sister = await company(w, "S");
      const supplier = (code: string) =>
        insert("suppliers", { company_id: sister.id, code: `${w.tag}${code}`, legal_name: `Mill ${code}`, email: "" });
      const used = await supplier("USED");
      const unused = await supplier("UNUSED");
      await insert("containers", {
        company_id: w.companyId,
        container_number: `${w.tag}C`,
        supplier_id: used,
        import_date: "2026-03-01",
      });
      await asRuntimeRole(w);
      await w.q("SELECT set_config('app.current_company_id', $1, true)", [String(w.companyId)]);
      const seen = await w.q("SELECT id FROM suppliers WHERE id = ANY($1)", [[used, unused]]);
      expect(seen).toEqual([{ id: used }]);
      expect(await w.q("UPDATE suppliers SET email = 'x' WHERE id = $1 RETURNING id", [used])).toEqual([]);
    }, erp));

  it("lists the parent's suppliers for a company that has none, and a subsidiary's supplier it posted to", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const parent = await company(w, "P");
      const subsidiary = await company(w, "S", { parent_company_id: w.companyId });
      await w.q("UPDATE companies SET parent_company_id = $1 WHERE id = $2", [parent.id, w.companyId]);
      const supplier = (companyId: number, code: string) =>
        insert("suppliers", { company_id: companyId, code: `${w.tag}${code}`, legal_name: `Mill ${code}`, email: "" });
      const inherited = await supplier(parent.id, "PARENT");
      const posted = await supplier(subsidiary.id, "POSTED");
      const foreign = await supplier(subsidiary.id, "UNUSED");
      const voucher = await insert("vouchers", {
        company_id: w.companyId,
        voucher_number: `${w.tag}-SUP`,
        voucher_type: "Journal",
        voucher_date: "2026-03-01",
        total_amount: "10",
      });
      const line =
        "INSERT INTO voucher_entries (voucher_id, ledger_account_id, supplier_id, debit_amount, credit_amount)";
      await w.q(`${line} VALUES ($1, $2, NULL, 10, 0), ($1, NULL, $3, 0, 10)`, [voucher, await cashOf(w), posted]);
      await asRuntimeRole(w);

      const stats: { id: number }[] = await ok(w, "get", "/api/suppliers/stats");
      const ids = stats.map((row) => row.id);
      expect(ids).toEqual(expect.arrayContaining([inherited, posted]));
      expect(ids).not.toContain(foreign);
      // The ordinary list stays strict to the open company.
      expect(await ok(w, "get", "/api/suppliers")).toEqual([]);
    }, erp));

  it("saves tracking on another of the user's companies' containers, and on nobody else's", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const mine = await company(w, "M");
      const foreign = await company(w, "F");
      await join(w, mine.id);
      const container = async (companyId: number, code: string) =>
        insert("containers", {
          company_id: companyId,
          container_number: `${w.tag}${code}`,
          supplier_id: await insert("suppliers", {
            company_id: companyId,
            code: `${w.tag}${code}`,
            legal_name: `Mill ${code}`,
            email: "",
          }),
          import_date: "2026-03-01",
        });
      const spContainer = (companyId: number, code: string) =>
        insert("sp_containers", {
          company_id: companyId,
          container_number: `${w.tag}${code}`,
          invoice_number: `${w.tag}${code}`,
          invoice_date: "2026-03-01",
          supplier_name: "Mill",
          status: "open",
        });
      const own = { erp: await container(mine.id, "M"), sp: await spContainer(mine.id, "MS") };
      const theirs = { erp: await container(foreign.id, "F"), sp: await spContainer(foreign.id, "FS") };
      for (const [companyId, note] of [
        [mine.id, "Call first"],
        [foreign.id, "Not yours"],
      ]) {
        await w.q("INSERT INTO git_agent_notes (company_id, agent_name, note) VALUES ($1, 'NAHLI', $2)", [
          companyId,
          note,
        ]);
        await w.q(
          "INSERT INTO git_agent_adjustments (company_id, agent_name, description, amount, type) VALUES ($1, 'NAHLI', $2, 12.5, 'debit')",
          [companyId, note]
        );
        await w.q(
          "INSERT INTO git_prepaid_designations (company_id, agent_name, container_id) VALUES ($1, 'NAHLI', $2)",
          [companyId, companyId === mine.id ? own.erp : theirs.erp]
        );
      }
      await asRuntimeRole(w);
      const save = (path: string) =>
        w.agent.patch(path).send({ trackingLocation: "Beira", agent: "NAHLI", dutyFee: "100" });

      for (const path of [`/api/containers/${own.erp}/tracking`, `/api/git/sp-containers/${own.sp}/tracking`]) {
        const saved = await save(path);
        expect(saved.status, `${path} ${saved.text}`).toBe(200);
      }
      for (const path of [`/api/containers/${theirs.erp}/tracking`, `/api/git/sp-containers/${theirs.sp}/tracking`]) {
        const refused = await save(path);
        expect([403, 404], `${path} ${refused.text}`).toContain(refused.status);
      }

      // The "all companies" views count the other company's two containers, and nobody else's.
      const summary = await ok(w, "get", "/api/git/summary?allCompanies=true");
      expect(summary.summary.total).toBe(2);
      const duty = await ok(w, "get", "/api/git/agent-duty-summary?allCompanies=true");
      const dutyOf = duty.companies.find((row: { companyId: number }) => row.companyId === mine.id);
      expect(dutyOf.agents.map((row: { agentName: string }) => row.agentName)).toEqual(["NAHLI"]);
      // Its note, manual entry and prepaid container come with it; the foreign company's never do.
      expect(dutyOf.agents[0]).toMatchObject({
        note: "Call first",
        adjustments: [{ description: "Call first", amount: 12.5, type: "debit" }],
        prepaidContainerIds: [own.erp],
      });
      expect(duty.companies.map((row: { companyId: number }) => row.companyId)).not.toContain(foreign.id);
      expect(JSON.stringify(duty)).not.toContain("Not yours");
      // Reading another company's cards on their own, or changing them, is still refused.
      expect((await w.agent.get(`/api/git/agent-notes-bulk/${mine.id}`)).status).toBe(403);
      expect((await w.agent.put(`/api/git/agent-note/${mine.id}/NAHLI`).send({ note: "x" })).status).toBe(403);

      await w.q("RESET ROLE");
      expect(await w.q("SELECT tracking_location AS at FROM containers WHERE id = $1", [own.erp])).toEqual([
        { at: "Beira" },
      ]);
      expect(
        await w.q("SELECT id FROM containers WHERE id = $1 AND tracking_location = 'Beira'", [theirs.erp])
      ).toEqual([]);
    }, erp));

  it("opens an employee statement of another of the user's companies, and of nobody else's", () =>
    withFactoryWorld(async (w) => {
      const mine = await company(w, "M");
      const foreign = await company(w, "F");
      await join(w, mine.id);
      const employee = (companyId: number, code: string) =>
        rowInserter(w.one)("employees", {
          company_id: companyId,
          code: `${w.tag}${code}`,
          first_name: "Ana",
          last_name: code,
          join_date: "2026-01-01",
        });
      const own = await employee(mine.id, "OWN");
      const theirs = await employee(foreign.id, "THEIRS");
      await asRuntimeRole(w);

      for (const query of ["", "?page=1&pageSize=25"]) {
        expect(await ok(w, "get", `/api/accounts/employee/${own}/transactions${query}`)).toBeTruthy();
        const refused = await w.agent.get(`/api/accounts/employee/${theirs}/transactions${query}`);
        expect([403, 404], refused.text).toContain(refused.status);
      }
    }, erp));

  it("shows the ERP container's arrival on the factory invoice that names it", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const importer = await company(w, "I");
      const number = `${w.tag}BOX`;
      await insert("containers", {
        company_id: importer.id,
        container_number: number,
        supplier_id: await insert("suppliers", {
          company_id: importer.id,
          code: `${w.tag}MILL`,
          legal_name: "Mill",
          email: "",
        }),
        import_date: "2026-03-01",
        eta: "2026-04-01",
      });
      const { orderId } = await loadingWithBales(w, ["10"]);
      await w.q("SET LOCAL session_replication_role = replica");
      await w.q("UPDATE customer_orders SET status = 'VERIFIED', container_number = $1 WHERE id = $2", [
        number,
        orderId,
      ]);
      await w.q("SET LOCAL session_replication_role = origin");
      await asRuntimeRole(w);
      const rows: { id: number; eta: string }[] = await ok(w, "get", "/api/factory/invoice-container-tracking");
      expect(rows.map((row) => [row.id, row.eta])).toEqual([[orderId, "2026-04-01"]]);
    }));

  it("repairs a completed order's bale at start-up, before any company is chosen", () =>
    withFactoryWorld(async (w) => {
      const { bales } = await loadingWithBales(w, ["10"]);
      const baleId = bales[0].baleId;
      // The state legacy writers left behind; today's guard trigger refuses it.
      await w.q("SET LOCAL session_replication_role = replica");
      await w.q("UPDATE customer_orders SET status = 'SOLD' WHERE company_id = $1", [w.companyId]);
      await w.q("UPDATE factory_bales SET status = 'IN_STOCK' WHERE id = $1", [baleId]);
      await w.q("SET LOCAL session_replication_role = origin");
      await asRuntimeRole(w);
      await runBootHistoricalReconciliation();
      await w.q("RESET ROLE");
      expect(await w.q("SELECT status FROM factory_bales WHERE id = $1", [baleId])).toEqual([{ status: "SOLD" }]);
    }));

  it("shows a linked container to its buyer while the trade is active, and to nobody else", () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const trade = await w.trade("A");
      const {
        rows: [third],
      } = await client.query<{ id: number }>(
        "INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id",
        [`${w.tag}T`]
      );
      await client.query("SET LOCAL ROLE erp_app");
      const seenBy = async (companyId: number) => {
        await client.query(
          `SELECT set_config('app.company_scope_maintenance', 'off', true), set_config('app.authorized_company_ids', '', true),
                  set_config('app.current_company_id', $1, true)`,
          [String(companyId)]
        );
        return (await client.query("SELECT id FROM containers WHERE id = $1", [trade.containerId])).rowCount;
      };
      expect(await seenBy(w.destinationCompanyId)).toBe(1);
      expect(await seenBy(third.id)).toBe(0);
      const removed = await client.query("DELETE FROM containers WHERE id = $1", [trade.containerId]);
      expect(removed.rowCount).toBe(0);
    }));
});
