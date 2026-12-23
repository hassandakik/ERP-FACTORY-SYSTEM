import type { PoolClient } from "pg";
import type { Actor } from "hmd-system-connector/security";
import Decimal from "decimal.js";
import { eq } from "drizzle-orm";
import { intercompanyPosConfigs } from "@shared/schema";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { postSaleMirrorTx } from "../../routes/helpers/intercompanyHelpersHelpers";
import { connectorTransaction } from "./connectorTransaction";
import { erpAdmin, one } from "./moduleSupport";
import { openPeriodRevision } from "./accountingMutationSupport";
import { journal, pair } from "./modulePosting";

export async function prepareMirror(
  db: PoolClient,
  actor: Actor,
  {
    c,
    d,
    cash,
    amount,
    day,
    key,
  }: { c: number; d: number | undefined; cash: number; amount: string; day: string; key: string }
) {
  const tx = connectorTransaction(db);
  await db.query("select pg_advisory_xact_lock(74123,$1)", [c]);
  const [config] = await tx
    .select()
    .from(intercompanyPosConfigs)
    .where(eq(intercompanyPosConfigs.sourceCompanyId, c))
    .for("share");
  if (!config?.enabled && !d) return;
  if (
    !d ||
    d === c ||
    !config?.enabled ||
    config.skipSourceVoucher ||
    config.destCompanyId !== d ||
    !(await erpAdmin(db, actor, d))
  )
    throw Error("Invalid mirror scope");
  const { sourceIntercoAccountId: sourceIntercoId, destIntercoAccountId: destinationIntercoId } = config;
  const scope = createTenantDatabaseScope(c, [c, d], "authorized-companies");
  return runWithDatabaseScopeRuntimeContext(scope, async () => {
    await openPeriodRevision(tx, d, day);
    const { id: destinationCashId } = await one<{ id: number }>(
      db,
      `select a.id from intercompany_account_links l
 join ledger_accounts a on a.company_id=l.dest_company_id and a.id=l.dest_ledger_account_id and a.active and a.deleted_at is null and a.account_type='Cash' and coalesce(a.opening_balance_currency,'USD')='USD'
 join companies co on co.id=a.company_id and co.base_currency='USD'
 join ledger_accounts s on s.company_id=l.source_company_id and s.id=$4 and s.active and s.deleted_at is null and s.account_type in ('Asset','Liability')
 join ledger_accounts t on t.company_id=l.dest_company_id and t.id=$5 and t.active and t.deleted_at is null and t.account_type in ('Asset','Liability')
 where l.source_company_id=$1 and l.dest_company_id=$2 and l.source_ledger_account_id=$3 and l.active for share`,
      [c, d, cash, sourceIntercoId, destinationIntercoId]
    );
    const entries = (suffix: string, dr: number, cr: number) =>
      pair(key + suffix, dr, cr, amount).map((x) => ({ ...x, accountKind: "ledger" }));
    const sourceJournals = entries(":src", sourceIntercoId, cash),
      destinationJournals = entries(":dst", destinationCashId, destinationIntercoId);
    return {
      effect: {
        destinationCompanyId: d,
        sourceIntercoId,
        destinationIntercoId,
        destinationCashId,
        amount,
        sourceJournals,
        destinationJournals,
      },
      save: (saleVoucherId: number) =>
        runWithDatabaseScopeRuntimeContext(scope, async () => {
          const result = await postSaleMirrorTx(tx, config, {
            saleVoucherId,
            cashAccountId: cash,
            amount: new Decimal(amount),
            date: day,
          });
          if (!result?.src || result.src.replayed || result.dst.replayed) throw Error("Incomplete mirror");
          await journal(db, c, result.src.voucher.id, day, sourceJournals);
          await journal(db, d, result.dst.voucher.id, day, destinationJournals);
        }),
    };
  });
}
