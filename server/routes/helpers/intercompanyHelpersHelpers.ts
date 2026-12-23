// Extracted from ./intercompanyHelpers.ts
import Decimal from "decimal.js";
import { db, type DbTransaction } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import {
  intercompanyAccountLinks,
  intercompanyPosConfigs,
  companies,
  ledgerAccounts,
  type IntercompanyPosConfig,
} from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";
import {
  createTenantDatabaseScope,
  getDatabaseScopeRuntimeContext,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import { pairLines, postErpVoucherTx } from "../../services/accounting/erp-voucher-posting/erpVoucherPosting";
import {
  getCompanyRequestRuntimeContext,
  runWithCompanyRequestRuntimeContext,
} from "../../services/security/companyRequestRuntimeContext";

const INTERCO_LOCK_NAMESPACE = 74_123;

export const ZERO = new Decimal(0);

export const INTERCO_POS_SOURCE_TYPE = "intercompany-pos-src";

export const INTERCO_POS_DEST_TYPE = "intercompany-pos-dst";

export function money(value: Decimal.Value | null | undefined): Decimal {
  if (value === null || value === undefined || value === "") return ZERO;
  return new Decimal(value);
}

export async function loadEnabledConfig(sourceCompanyId: number): Promise<IntercompanyPosConfig | null> {
  const [config] = await db
    .select()
    .from(intercompanyPosConfigs)
    .where(eq(intercompanyPosConfigs.sourceCompanyId, sourceCompanyId));
  return config && config.enabled ? config : null;
}

/**
 * Runs `work` in a transaction scoped to the source company plus the configured
 * destination, serialized per source company.
 */
export async function runIntercompanyTransaction<T>(
  sourceCompanyId: number,
  config: IntercompanyPosConfig,
  work: (tx: DbTransaction) => Promise<T>
): Promise<T> {
  const current = getDatabaseScopeRuntimeContext();
  if (current?.kind === "tenant" && current.companyId !== sourceCompanyId) {
    logger.error("[IntercompanyPOS] Refused: posting company differs from the request scope", {
      sourceCompanyId,
      requestCompanyId: current.companyId,
    });
    throw new Error("intercompany_pos_scope_mismatch");
  }
  const scope = createTenantDatabaseScope(sourceCompanyId, [config.destCompanyId], "authorized-companies");
  const run = () =>
    runWithDatabaseScopeRuntimeContext(scope, () =>
      db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${INTERCO_LOCK_NAMESPACE}, ${sourceCompanyId})`);
        return work(tx);
      })
    );
  // The engine asserts each company's transaction scope against the request:
  // the destination is authorized by the stored configuration (above).
  const request = getCompanyRequestRuntimeContext();
  if (!request) return run();
  const authorizedCompanyIds = [...new Set([...(request.authorizedCompanyIds ?? []), config.destCompanyId])];
  return runWithCompanyRequestRuntimeContext({ ...request, authorizedCompanyIds }, run);
}

export async function isGoldenCoastCompany(tx: DbTransaction, companyId: number): Promise<boolean> {
  // Golden Coast has its own atomic, paired HADI settlement. Letting this
  // transfer run as well credits the source cash a second time.
  const rows = await tx
    .select({ subType: ledgerAccounts.subType })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        sql`${ledgerAccounts.subType} IN ('gc_partner_capital', 'gc_owner_capital')`,
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt)
      )
    );
  const roles = new Set(rows.map((row) => row.subType));
  return roles.has("gc_partner_capital") && roles.has("gc_owner_capital");
}

/** The configured destination cash account for a source cash account (no name lookup). */
async function linkedDestinationCashAccountTx(
  tx: DbTransaction,
  config: IntercompanyPosConfig,
  cashAccountId: number
): Promise<number | null> {
  const [link] = await tx
    .select({ destLedgerAccountId: intercompanyAccountLinks.destLedgerAccountId })
    .from(intercompanyAccountLinks)
    .innerJoin(
      ledgerAccounts,
      and(
        eq(ledgerAccounts.id, intercompanyAccountLinks.destLedgerAccountId),
        eq(ledgerAccounts.companyId, config.destCompanyId),
        isNull(ledgerAccounts.deletedAt)
      )
    )
    .where(
      and(
        eq(intercompanyAccountLinks.sourceCompanyId, config.sourceCompanyId),
        eq(intercompanyAccountLinks.sourceLedgerAccountId, cashAccountId),
        eq(intercompanyAccountLinks.destCompanyId, config.destCompanyId),
        eq(intercompanyAccountLinks.active, true)
      )
    )
    .orderBy(intercompanyAccountLinks.id)
    .limit(1);
  return link?.destLedgerAccountId ?? null;
}

export interface IntercompanyPosSale {
  saleVoucherId: number;
  cashAccountId: number;
  amount: Decimal;
  date: string;
}

/** Posts the mirror journals of one sale (both companies) in `tx`. */
export async function postSaleMirrorTx(tx: DbTransaction, config: IntercompanyPosConfig, sale: IntercompanyPosSale) {
  const sourceCompanyId = config.sourceCompanyId;
  const [srcCompanyRow] = await tx
    .select({ name: companies.name })
    .from(companies)
    .where(eq(companies.id, sourceCompanyId));
  const [dstCompanyRow] = await tx
    .select({ name: companies.name })
    .from(companies)
    .where(eq(companies.id, config.destCompanyId));
  const srcCompanyName = srcCompanyRow?.name ?? `Company ${sourceCompanyId}`;
  const dstCompanyName = dstCompanyRow?.name ?? `Company ${config.destCompanyId}`;

  const [cashAccount] = await tx
    .select({ id: ledgerAccounts.id })
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.id, sale.cashAccountId), eq(ledgerAccounts.companyId, sourceCompanyId)));
  if (!cashAccount) return;
  const saleKey = `${sale.saleVoucherId}:${sale.cashAccountId}`;

  // Source voucher: Dr source interco / Cr cash. Skipped for SP companies so
  // Cash in Net Position is not reduced; only the destination side is needed.
  let src;
  if (!config.skipSourceVoucher) {
    const narration = `Cash transferred to ${dstCompanyName} – ${sale.date}`;
    src = await postErpVoucherTx(tx, {
      companyId: sourceCompanyId,
      voucherType: "Journal",
      voucherDate: sale.date,
      description: narration,
      lines: pairLines(
        { ledgerAccountId: config.sourceIntercoAccountId },
        { ledgerAccountId: sale.cashAccountId },
        sale.amount,
        narration
      ),
      source: { type: INTERCO_POS_SOURCE_TYPE, id: saleKey },
    });
  }

  const destCashAccountId = await linkedDestinationCashAccountTx(tx, config, sale.cashAccountId);
  if (!destCashAccountId) {
    logger.warn(
      `[IntercompanyPOS] No intercompany account link from cash account ${sale.cashAccountId} to company ${config.destCompanyId}. Dest voucher skipped.`
    );
    return;
  }
  const narration = `Cash received from ${srcCompanyName} – ${sale.date}`;
  const dst = await postErpVoucherTx(tx, {
    companyId: config.destCompanyId,
    voucherType: "Journal",
    voucherDate: sale.date,
    description: narration,
    lines: pairLines(
      { ledgerAccountId: destCashAccountId },
      { ledgerAccountId: config.destIntercoAccountId },
      sale.amount,
      narration
    ),
    source: { type: INTERCO_POS_DEST_TYPE, id: `${sourceCompanyId}:${saleKey}` },
  });
  return { src, dst };
}

/**
 * Mirrors one cash POS sale into the intercompany journals (one per company).
 * Called after the sale commits; never throws (a sale must not fail on its
 * mirror), but the mirror is all-or-nothing and `recalculateIntercompanyForDate`
 * rebuilds it. Resolves true when the mirror is posted or not applicable.
 */
export async function runIntercompanyPosTransfer(
  sourceCompanyId: number,
  cashAccountId: number,
  saleAmount: Decimal.Value,
  saleDateStr: string,
  saleVoucherId: number
): Promise<boolean> {
  try {
    const amount = money(saleAmount).toDecimalPlaces(2);
    if (!amount.gt(ZERO)) return true;
    const config = await loadEnabledConfig(sourceCompanyId);
    if (!config) return true;

    await runIntercompanyTransaction(sourceCompanyId, config, async (tx) => {
      if (await isGoldenCoastCompany(tx, sourceCompanyId)) return;
      await postSaleMirrorTx(tx, config, { saleVoucherId, cashAccountId, amount, date: saleDateStr });
    });
    return true;
  } catch (err: unknown) {
    logger.error("[IntercompanyPOS] Auto-transfer failed; nothing was posted. Recalculate the date to rebuild it.", {
      sourceCompanyId,
      saleDate: saleDateStr,
      error: getErrorMessage(err) ?? err,
    });
    return false;
  }
}
