import { describe, it, expect, afterAll } from "vitest";
import { Pool } from "pg";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";
import type { Intent, Json } from "hmd-system-connector/security";
import { businessWrites } from "../server/services/hmdConnector/businessWrites";
import { selectedRules } from "../server/services/hmdConnector/isolatedRegistry";
import { permits } from "../server/services/hmdConnector/isolatedPolicy";
import entries from "../server/services/hmdConnector/business-writes.json";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(async () => {
  await pool.end();
});
describe("ledger actions", () => {
  it.each(entries)(
    "scopes $resource $action, rejects altered and stale plans and rolls back",
    async ({ resource, action, permission }) => {
      const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
      if (process.env.NODE_ENV !== "test" || !["127.0.0.1", "localhost"].includes(url.hostname))
        throw Error("Local test only");
      const db = await pool.connect();
      try {
        await db.query("begin");
        const companyType = resource.split(".")[0];
        const companyId = Number(
          (
            await db.query(
              "insert into companies(code,name,company_type) values('HMDLT','Ledger test',$1) returning id",
              [companyType]
            )
          ).rows[0].id
        );
        const employeeId = String(
          (await db.query("insert into users(username,password,active) values('hmdlt','fixture',true) returning id"))
            .rows[0].id
        );
        await db.query("insert into user_company_roles(user_id,company_id,role) values($1,$2,'Admin')", [
          employeeId,
          companyId,
        ]);
        const accountId = Number(
          (
            await db.query(
              "insert into ledger_accounts(company_id,code,name,account_type) values($1,'TEMP','Original','Asset') returning id",
              [companyId]
            )
          ).rows[0].id
        );
        const layer = businessWrites(createNodeSecurityCrypto());
        const base = "business." + resource + "." + action;
        const grant = { companyId, employeeId, operations: [base + ".preview", base + ".post"] };
        const rules = selectedRules([grant]);
        const rule = rules.get(base + ".post");
        if (!rule) throw Error(base);
        const access = {
          companyId,
          employeeId,
          companyType,
          grant,
          locationId: null,
          hidden: [],
          role: "Admin",
          viewOnly: false,
          can: () => true,
        };
        expect(rule.permission).toBe(permission);
        expect(permits({ ...access, grant: { ...grant, approve: true } }, rule, true)).toBe(true);
        expect(permits(access, rule, false)).toBe(true);
        expect(permits(access, rule, true)).toBe(false);
        expect(permits({ ...access, companyType: "retail" }, rule, false)).toBe(false);
        expect(permits({ ...access, can: (_, verb) => verb !== action }, rule, false)).toBe(false);
        const actor = { employeeId, authEpoch: "a", enrollmentEpoch: "e", familyId: "f", clientId: "c", resource: "r" };
        async function journal(): Promise<Record<string, Json>> {
          const other = (
            await db.query(
              "insert into ledger_accounts(company_id,code,name,account_type) values($1,'TEMP2','Expense','Expense') returning id",
              [companyId]
            )
          ).rows[0].id;
          const voucherId = Number(
            (
              await db.query(
                "insert into vouchers(company_id,voucher_type,voucher_date,effective_date,voucher_number,total_amount,source_module,currency,optional) values($1,'Journal','2025-01-01','2025-01-01','HMDTEST',10,$2,'USD',$3) returning id",
                [companyId, companyType === "factory" ? "FACTORY" : "ERP", action === "finalize"]
              )
            ).rows[0].id
          );
          await db.query(
            "insert into voucher_entries(company_id,voucher_id,ledger_account_id,debit_amount,credit_amount) values ($1,$2,$3,10,0),($1,$2,$4,0,10)",
            [companyId, voucherId, accountId, other]
          );
          return action === "finalize"
            ? { voucherId }
            : { voucherId, reason: "Synthetic correction", reversalDate: "2025-01-02" };
        }
        const request: Record<string, Json> =
          action === "reverse" || action === "finalize"
            ? await journal()
            : action === "create"
              ? { name: "Created", code: "NEWLED", accountType: "Asset" }
              : action === "edit"
                ? { name: "Renamed", accountId }
                : { accountId };
        function invocation(suffix: string, input: Json) {
          const op = layer.tools.find((t) => t.operation.id === base + suffix)?.operation;
          if (!op) throw Error(base);
          const intent: Intent = {
            operationId: op.id,
            action: op.action,
            version: op.version,
            risk: op.risk,
            companyId,
            resource,
            input: op.parseInput(input),
            idempotencyKey: suffix === ".post" ? "test-key" : null,
          };
          return { intent, run: async () => op.execute(db, actor, intent) };
        }
        expect(() => invocation(".preview", { ...request, companyId })).toThrow();
        const { previewId, summary } = (await invocation(".preview", request).run()) as {
          previewId: string;
          summary: string;
        };
        const post = invocation(".post", { previewId, request, summary });
        expect(layer.checkApprovalIntent({ ...actor, employeeId: "foreign" }, post.intent)).toBe(false);
        await expect(invocation(".post", { previewId, request, summary: "altered" }).run()).rejects.toThrow();
        await db.query("savepoint before_write");
        await expect(post.run()).resolves.toHaveProperty("receiptId");
        if (action === "finalize") {
          const status = async () =>
            (await db.query("select optional from vouchers where company_id=$1", [companyId])).rows[0].optional;
          expect(await status()).toBe(false);
          await expect(post.run()).rejects.toThrow();
          await db.query("rollback to before_write");
          expect(await status()).toBe(true);
          return;
        }
        if (action === "reverse") {
          const count = async () =>
            (await db.query("select id from vouchers where company_id=$1", [companyId])).rowCount;
          expect(await count()).toBe(2);
          await db.query("rollback to before_write");
          expect(await count()).toBe(1);
          return;
        }
        const audits = async () =>
          (
            await db.query(
              "select action from audit_log where company_id=$1 and user_id=$2 and table_name='ledger_accounts'",
              [companyId, employeeId]
            )
          ).rows;
        expect(await audits()).toHaveLength(1);
        const saved = await db.query("select name,deleted_at from ledger_accounts where company_id=$1 and code=$2", [
          companyId,
          action === "create" ? "NEWLED" : "TEMP",
        ]);
        expect(saved.rows[0].name).toBe(action === "edit" ? "Renamed" : action === "create" ? "Created" : "Original");
        expect(!!saved.rows[0].deleted_at).toBe(action === "delete");
        await expect(post.run()).rejects.toThrow();
        await db.query("rollback to before_write");
        expect(await audits()).toHaveLength(0);
        if (action !== "create") {
          await db.query("update ledger_accounts set name='Changed' where id=$1", [accountId]);
          await expect(post.run()).rejects.toThrow();
          await db.query("rollback to before_write");
        }
        expect(
          (await db.query("select name from ledger_accounts where company_id=$1 and deleted_at is null", [companyId]))
            .rows
        ).toEqual([{ name: "Original" }]);
      } finally {
        await db.query("rollback");
        db.release();
      }
    }
  );
});
