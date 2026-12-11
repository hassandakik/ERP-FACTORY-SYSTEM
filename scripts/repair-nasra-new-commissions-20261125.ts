/**
 * Scoped commission-only repair. Dry-run by default.
 * Apply on the authorized application shell:
 * npx tsx scripts/repair-nasra-new-commissions-20261125.ts --apply --confirm=NASRA_NEW_2500
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, pool } from "../server/db";
import { factoryContainers, factorySuppliers, ledgerAccounts, vouchers, voucherEntries } from "../shared/schema";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";
import { editPostedFactoryVoucherTx } from "../server/services/factory/factoryVoucherCorrection";
import { writeAuditEvent } from "../server/services/audit";
import { toMoney } from "../server/lib/money";

const company = 12;
const targets = [
  [232, "BSIU8063240", 18092],
  [233, "CMAU7102652", 18090],
  [234, "GESU6457067", 18088],
  [235, "APHU7271973", 18086],
  [236, "BEAU4044391", 18084],
] as const;
const apply = process.argv.includes("--apply");
if (apply && !process.argv.includes("--confirm=NASRA_NEW_2500")) throw new Error("Explicit confirmation required");
function check(ok: unknown, why: string): asserts ok {
  if (!ok) throw new Error("NASRA repair refused: " + why);
}

async function main() {
  const report = await db.transaction(async (tx) => {
    if (!apply) await tx.execute(sql`SET TRANSACTION READ ONLY`);
    await assertTransactionCompanyScope(tx, company);
    if (apply) await tx.execute(sql`SELECT pg_advisory_xact_lock(12, 20261125)`);
    const parties = await tx.select().from(factorySuppliers).where(eq(factorySuppliers.companyId, company));
    check(parties.find((p) => p.id === 62)?.parentId === 63, "supplier parent changed");
    check(parties.find((p) => p.id === 27)?.name === "NASRA", "old broker changed");
    check(parties.find((p) => p.id === 63)?.name === "NASRA NEW ACC", "new broker changed");
    let [account] = await tx.select().from(ledgerAccounts).where(
      and(eq(ledgerAccounts.companyId, company), eq(ledgerAccounts.code, "COMM_SUP_63"))
    );
    if (account) check(account.active && !account.deletedAt && account.accountType === "LIABILITY", "new account invalid");
    const results = [];
    for (const [id, number, voucherId] of targets) {
      if (apply) await tx.execute(sql`SELECT id FROM factory_containers WHERE company_id = 12 AND id = ${id} FOR UPDATE`);
      const [c] = await tx.select().from(factoryContainers).where(and(eq(factoryContainers.companyId, company), eq(factoryContainers.id, id)));
      check(c && !c.deletedAt && c.containerNumber === number && c.supplierId === 62 && c.status === "PENDING" &&
        c.commissionCurrencyCode === "USD" && toMoney(c.commissionAmount).eq(500) &&
        c.commissionFxRateConfirmed && toMoney(c.commissionFxRateToUsd).eq(1), number + " identity/amount changed");
      const js = await tx.select().from(vouchers).where(and(eq(vouchers.companyId, company), isNull(vouchers.deletedAt),
        sql`(${vouchers.voucherNumber} = ${"FACTORY-COMM-" + id} OR ${vouchers.voucherNumber} LIKE ${"FACTORY-COMM-" + id + "-%"})`));
      const v = js[0];
      check(js.length === 1 && v?.id === voucherId && !v.optional && !v.reversalOfVoucherId &&
        v.currency === "USD" && toMoney(v.totalAmount).eq(500), number + " journal changed");
      const lines = await tx.select().from(voucherEntries).where(and(eq(voucherEntries.companyId, company), eq(voucherEntries.voucherId, voucherId)));
      const dr = lines.find((l) => l.ledgerAccountId === 814 && l.factorySupplierId === null && toMoney(l.debitAmount).eq(500) && toMoney(l.creditAmount).isZero());
      const cr = lines.find((l) => l.ledgerAccountId === null && toMoney(l.debitAmount).isZero() && toMoney(l.creditAmount).eq(500));
      check(lines.length === 2 && dr && cr, number + " unexpected journal lines");
      const done = c.commissionSupplierId === 63 && account && c.commissionAccountId === account.id && cr.factorySupplierId === 63;
      check(done || (c.commissionSupplierId === 27 && c.commissionAccountId === 804 && cr.factorySupplierId === 27),
        number + " before-image drifted");
      results.push({ number, voucherId, amountUSD: 500, status: done ? "already-correct" : apply ? "applied" : "would-reassign" });
      if (!apply || done) continue;
      if (!account) {
        [account] = await tx.insert(ledgerAccounts).values({
          companyId: company, code: "COMM_SUP_63", name: "Commission Payable - NASRA NEW ACC",
          accountType: "LIABILITY", active: true, isHidden: false,
        }).returning();
      }
      check(account, "new account missing");
      const accountId = account.id;
      await editPostedFactoryVoucherTx(tx, {
        companyId: company, voucherIds: [voucherId], reason: "Owner-approved NASRA NEW commission reassignment",
        actor: { userId: "system", username: "approved-nasra-repair" },
      }, async () => {
        const [line] = await tx.update(voucherEntries).set({ factorySupplierId: 63 }).where(and(
          eq(voucherEntries.companyId, company), eq(voucherEntries.voucherId, voucherId), eq(voucherEntries.id, cr.id),
          eq(voucherEntries.factorySupplierId, 27)
        )).returning();
        check(line?.factorySupplierId === 63 && toMoney(line.creditAmount).eq(500), number + " credit verification failed");
      });
      const [updated] = await tx.update(factoryContainers).set({
        commissionSupplierId: 63, commissionAccountId: accountId, updatedAt: new Date(),
      }).where(and(eq(factoryContainers.companyId, company), eq(factoryContainers.id, id))).returning();
      check(updated?.commissionSupplierId === 63 && updated.commissionAccountId === accountId, number + " container verification failed");
      await writeAuditEvent({
        userId: "system", username: "approved-nasra-repair", companyId: company, action: "repair",
        tableName: "factory_containers", recordId: id, recordIdentifier: number,
        reason: "Owner-approved USD 500 commission reclassification",
        changes: {
          commissionSupplierId: { old: 27, new: 63 },
          commissionAccountId: { old: 804, new: accountId },
        },
      }, tx);
    }
    return results;
  });
  console.log(JSON.stringify(report, null, 2));
}
main().catch((err: unknown) => { console.error(err); process.exitCode = 1; }).finally(() => pool.end());
