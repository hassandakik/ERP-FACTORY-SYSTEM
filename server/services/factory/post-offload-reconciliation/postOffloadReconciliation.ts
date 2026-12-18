import { checkUndoLog, checkInventory, checkCharges, readContainer } from "./offloadReconciliationChecks";
import { pool } from "../../../db";
import type { PostOffloadHistoricalReplayResult } from "../post-offload-historical-replay/postOffloadHistoricalReplay";
import {
  POST_OFFLOAD_REPORT_QUERY_KEYS,
  errorMessage,
  loadDaybook,
  reconcileActiveVoucher,
  uniqueIssues,
  verifyOriginalDaybook,
  type ChargeRow,
  type PostOffloadReconciliationResult,
  type PostOffloadReconciliationStatus,
  type ReconciliationQueryClient,
} from "./postOffloadReconciliationReconcileActiveVoucher";
import { verifyDeletedCharge } from "./postOffloadReconciliationVerifyDeletedCharge";
export { POST_OFFLOAD_REPORT_QUERY_KEYS } from "./postOffloadReconciliationReconcileActiveVoucher";
export type {
  PostOffloadReconciliationResult,
  PostOffloadReconciliationStatus,
} from "./postOffloadReconciliationReconcileActiveVoucher";

export async function reconcilePostOffloadMutation(params: {
  companyId: number;
  containerId: number;
  chargeId?: number | null;
  mutationAction: "CREATE" | "EDIT" | "UNDO" | "LEGACY_REBUILD";
  userId: string;
  username?: string | null;
  historicalReplay?: PostOffloadHistoricalReplayResult | null;
}): Promise<PostOffloadReconciliationResult> {
  const {
    companyId,
    containerId,
    chargeId = null,
    mutationAction,
    userId,
    username = null,
    historicalReplay = null,
  } = params;
  const client: ReconciliationQueryClient & { release(): void } = await pool.connect();
  let transactionStarted = false;

  const accountingIssues: string[] = [];
  const inventoryIssues: string[] = [];
  const undoIssues: string[] = [];
  let chargesChecked = 0;
  let activeVouchersChecked = 0;
  let voucherEntriesNormalized = 0;
  let daybookEntriesChecked = 0;
  let reversalsChecked = 0;
  let rawStockRowsChecked = 0;
  let containerCostPerKgUsd: string | null = null;
  let undoLogId: number | null = null;
  let undoFingerprint: string | null = null;
  let undoAlreadyUndone = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;
    await client.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
    await client.query("SELECT pg_advisory_xact_lock(9004, $1)", [companyId]);

    const containerResult = await client.query<{
      id: number;
      rate_per_kg_usd: string | null;
    }>(
      `SELECT id, rate_per_kg_usd
       FROM factory_containers
       WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL
       FOR UPDATE`,
      [containerId, companyId]
    );
    const container = readContainer(containerResult);
    containerCostPerKgUsd = container.rate_per_kg_usd;

    const chargeResult = await client.query<ChargeRow>(
      `SELECT id, amount, currency_code, fx_rate_to_usd, ledger_account_id,
              supplier_id, voucher_id, daybook_entry_id,
              reversal_daybook_entry_id, deleted_at
       FROM factory_offload_additional_charges
       WHERE company_id = $1 AND container_id = $2
       ORDER BY id
       FOR UPDATE`,
      [companyId, containerId]
    );
    chargesChecked = chargeResult.rows.length;
    checkCharges(chargesChecked, accountingIssues);

    for (const charge of chargeResult.rows) {
      if (charge.deleted_at) {
        const checked = await verifyDeletedCharge({
          client,
          companyId,
          containerId,
          charge,
          accountingIssues,
        });
        const applyCheckedVoucherChecked = () => {
          if (checked.voucherChecked) activeVouchersChecked += 1;
        };
        applyCheckedVoucherChecked();
        const applyCheckedDaybookChecked = () => {
          if (checked.daybookChecked) daybookEntriesChecked += 1;
        };
        applyCheckedDaybookChecked();
        const applyCheckedReversalChecked = () => {
          if (checked.reversalChecked) reversalsChecked += 1;
        };
        applyCheckedReversalChecked();
        continue;
      }

      const originalDaybook = await loadDaybook(client, charge.daybook_entry_id);
      verifyOriginalDaybook({
        row: originalDaybook,
        companyId,
        containerId,
        charge,
        issues: accountingIssues,
      });
      const applyOriginalDaybook = () => {
        if (originalDaybook) daybookEntriesChecked += 1;
      };
      applyOriginalDaybook();
      const voucher = await reconcileActiveVoucher({ client, charge, accountingIssues });
      const applyVoucherChecked = () => {
        if (voucher.voucherChecked) activeVouchersChecked += 1;
      };
      applyVoucherChecked();
      voucherEntriesNormalized += voucher.entriesNormalized;
    }

    const rawStockResult = await client.query<{
      id: number;
      cost_per_kg_usd: string | null;
    }>(
      `SELECT id, cost_per_kg_usd
       FROM factory_raw_stock
       WHERE company_id = $1 AND container_id = $2
       ORDER BY id
       FOR UPDATE`,
      [companyId, containerId]
    );
    rawStockRowsChecked = rawStockResult.rows.length;
    checkInventory(rawStockRowsChecked, inventoryIssues, container, rawStockResult, historicalReplay);

    const undoRequired = historicalReplay?.status === "applied";
    if (undoRequired) {
      const replayRecordId = chargeId ?? containerId;
      const auditResult = await client.query<{
        fingerprint: string | null;
      }>(
        `SELECT changes::jsonb ->> 'fingerprint' AS fingerprint
         FROM audit_log
         WHERE company_id = $1
           AND action = 'post_offload_historical_replay_applied'
           AND table_name = 'factory_offload_additional_charges'
           AND record_id = $2
         ORDER BY created_at DESC, id DESC
         LIMIT 1`,
        [companyId, replayRecordId]
      );
      undoFingerprint = auditResult.rows[0]?.fingerprint ?? null;
      if (!undoFingerprint) {
        undoIssues.push("historical replay audit fingerprint is missing");
      } else {
        const undoResult = await client.query<{
          id: number;
          undone_at: Date | null;
        }>(
          `SELECT id, undone_at
           FROM factory_recalc_undo_log
           WHERE company_id = $1
             AND operation_type = 'HISTORICAL_REPLAY_EXACT'
             AND scope_fingerprint = $2
           ORDER BY applied_at DESC NULLS LAST, id DESC
           LIMIT 1`,
          [companyId, undoFingerprint]
        );
        undoLogId = undoResult.rows[0]?.id ?? null;
        undoAlreadyUndone = Boolean(undoResult.rows[0]?.undone_at);
        checkUndoLog(undoLogId, undoIssues, undoAlreadyUndone);
      }
    }

    const allIssues = uniqueIssues([...accountingIssues, ...inventoryIssues, ...undoIssues]);
    const status: PostOffloadReconciliationStatus = allIssues.length === 0 ? "reconciled" : "repair_required";
    const result: PostOffloadReconciliationResult = {
      status,
      companyId,
      containerId,
      chargeId,
      accounting: {
        chargesChecked,
        activeVouchersChecked,
        voucherEntriesNormalized,
        daybookEntriesChecked,
        reversalsChecked,
        issues: uniqueIssues(accountingIssues),
      },
      inventory: {
        rawStockRowsChecked,
        containerCostPerKgUsd,
        issues: uniqueIssues(inventoryIssues),
      },
      reports: {
        serverReadCacheInvalidated: true,
        derivedFromLiveCostTables: true,
        queryKeys: POST_OFFLOAD_REPORT_QUERY_KEYS,
      },
      undo: {
        required: undoRequired,
        available: Boolean(undoLogId) && !undoAlreadyUndone,
        undoLogId,
        fingerprint: undoFingerprint,
        alreadyUndone: undoAlreadyUndone,
        issues: uniqueIssues(undoIssues),
      },
      issues: allIssues,
    };
    const resolveUserIdUsernameCompany = () => [
        userId || null,
        username,
        companyId,
        chargeId ?? containerId,
        `post-offload ${mutationAction.toLowerCase()} reconciliation — container ${containerId}`,
        JSON.stringify({
          mutationAction,
          historicalReplayStatus: historicalReplay?.status ?? null,
          status,
          accounting: result.accounting,
          inventory: result.inventory,
          reports: result.reports,
          undo: result.undo,
        }),
      ];
    await client.query(
      `INSERT INTO audit_log
         (user_id, username, company_id, action, table_name, record_id,
          record_identifier, changes, created_at)
       VALUES ($1, $2, $3, 'post_offload_reconciliation_completed',
               'factory_offload_additional_charges', $4, $5, $6::jsonb, NOW())`,
      resolveUserIdUsernameCompany()
    );

    await client.query("COMMIT");
    transactionStarted = false;
    return result;
  } catch (error) {
    if (transactionStarted) await client.query("ROLLBACK");
    const issue = errorMessage(error);
    return {
      status: "failed",
      companyId,
      containerId,
      chargeId,
      accounting: {
        chargesChecked,
        activeVouchersChecked,
        voucherEntriesNormalized,
        daybookEntriesChecked,
        reversalsChecked,
        issues: uniqueIssues([...accountingIssues, issue]),
      },
      inventory: {
        rawStockRowsChecked,
        containerCostPerKgUsd,
        issues: uniqueIssues(inventoryIssues),
      },
      reports: {
        serverReadCacheInvalidated: true,
        derivedFromLiveCostTables: true,
        queryKeys: POST_OFFLOAD_REPORT_QUERY_KEYS,
      },
      undo: {
        required: historicalReplay?.status === "applied",
        available: false,
        undoLogId,
        fingerprint: undoFingerprint,
        alreadyUndone: undoAlreadyUndone,
        issues: uniqueIssues(undoIssues),
      },
      issues: uniqueIssues([...accountingIssues, ...inventoryIssues, ...undoIssues, issue]),
    };
  } finally {
    client.release();
  }
}
