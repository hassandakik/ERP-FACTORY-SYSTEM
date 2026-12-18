import { mapContainerCharges } from "./mapContainerCharges";
import type { Request, Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import {
  pn,
  money,
  trackRow,
  linkSourceRow,
  resolveSupplier,
  findExistingContainerLink,
} from "./spMigrationRehearsalCommon";
import { getContainerChargeCandidates, getSourceContainerLines } from "./spMigrationRehearsalCharges";

import { resultRows, firstRow } from "../../../lib/queryResult";
import {
  containersFail,
  containersFinish,
  containersLoad,
  containersStart,
} from "./spMigrationRehearsalContainersSteps";
import {
  updateRehearsalSupplier,
  readRehearsalPurchaseOrder,
} from "../../../services/sp/migration-rehearsal/rehearsalContainerSuppliers";

export async function importContainers(req: Request, res: Response): Promise<Response | void> {
  const started = await containersStart(req, res);
  if (started.done) return started.value;
  const { pair, runId } = started;
  let rowsCreated = 0;
  const warnings: string[] = [];
  try {
    const loaded = await containersLoad(pair);
    const { stockItemMap, sourceAccounts, targetAccounts } = loaded;
    const { otwAssetAccount, otwClearingAccount, sourceContainersResult } = loaded;
    const summary = {
      containersCreated: 0,
      containersUpgraded: 0,
      linesCreated: 0,
      linesUnresolved: 0,
      supplierMatched: 0,
      supplierUnmatched: 0,
      otwVouchersCreated: 0,
      otwVouchersReused: 0,
      chargeMapped: 0,
      chargeReview: 0,
      chargeUnmapped: 0,
    };
    for (const sourceContainer of resultRows<{
      id: number;
      supplier_id: number | null;
      source_supplier_name: string | null;
      container_number: string | null;
      status: string | null;
      items_total: string | null;
      import_date: string | null;
    }>(sourceContainersResult)) {
      const sourceContainerId = pn(sourceContainer.id);
      const supplier = await resolveSupplier(
        sourceContainer.supplier_id ? pn(sourceContainer.supplier_id) : null,
        sourceContainer.source_supplier_name ?? null
      );
      const linkSupplier = () => {
        if (supplier.supplierId) summary.supplierMatched++;
        else summary.supplierUnmatched++;
        if (supplier.warning) warnings.push(`Container ${sourceContainer.container_number}: ${supplier.warning}`);
      };
      linkSupplier();

      const po = await readRehearsalPurchaseOrder(sourceContainerId);
      const status = ["otw", "open"].includes(String(sourceContainer.status ?? "").toLowerCase())
        ? "open"
        : "offloaded";
      const invoiceTotal = pn(po?.items_total ?? sourceContainer.items_total);
      const freight = pn(po?.freight);
      const invoiceNumber = String(po?.po_number ?? sourceContainer.container_number ?? `GC-${sourceContainerId}`);
      const migrationNote = `Migrated from ${pair.sourceCompany.name} ERP container #${sourceContainer.container_number}; supplier match: ${supplier.method}.`;

      const resolvePartnerContainer = async () => {
        let spContainerId = await findExistingContainerLink(pair.sourceId, pair.targetId, sourceContainerId);
        if (!spContainerId && sourceContainer.container_number) {
          const existingByNumber = await db.execute(sql`
          SELECT id FROM sp_containers
          WHERE company_id = ${pair.targetId}
            AND container_number = ${sourceContainer.container_number}
            AND notes ILIKE '%migrated from%erp container%'
          ORDER BY id ASC
          LIMIT 1
        `);
          spContainerId = pn(firstRow(existingByNumber)?.id);
          if (spContainerId) {
            await linkSourceRow(runId, "containers", sourceContainerId, "sp_containers", spContainerId);
          }
        }

        if (!spContainerId) {
          const inserted = await db.execute(sql`
          INSERT INTO sp_containers
            (company_id, supplier_id, supplier_name, container_number, invoice_number, invoice_date,
             invoice_total_usd, freight_estimate_usd, status, notes)
          VALUES
            (${pair.targetId}, ${supplier.supplierId}, ${supplier.supplierName}, ${sourceContainer.container_number},
             ${invoiceNumber}, ${sourceContainer.import_date}, ${money(invoiceTotal)}, ${money(freight)}, ${status},
             ${migrationNote})
          RETURNING id
        `);
          spContainerId = pn(resultRows(inserted)[0].id);
          await trackRow(runId, "sp_containers", spContainerId);
          await linkSourceRow(runId, "containers", sourceContainerId, "sp_containers", spContainerId);
          rowsCreated++;
          summary.containersCreated++;
        } else {
          await updateRehearsalSupplier(supplier, migrationNote, spContainerId, pair.targetId);
          summary.containersUpgraded++;
        }
        return spContainerId;
      };
      const spContainerId = await resolvePartnerContainer();

      const handleOpenContainer = async () => {
        if (status === "open") {
          const missingAccounts = !otwAssetAccount || !otwClearingAccount;
          if (missingAccounts || invoiceTotal <= 0) {
            const warningReason = () => (missingAccounts ? "Goods-OTW accounts are missing" : "invoice total is zero");
            warnings.push(
              `Container ${sourceContainer.container_number}: ${warningReason()}; no OTW voucher was created.`
            );
          } else {
            const deterministicNumber = `GC-OTW-${pair.targetId}-${sourceContainerId}`;
            const linkedVoucherResult = await db.execute(sql`
            SELECT goods_otw_voucher_id FROM sp_containers
            WHERE id = ${spContainerId} AND company_id = ${pair.targetId}
          `);
            let voucherId = pn(firstRow(linkedVoucherResult)?.goods_otw_voucher_id);
            if (!voucherId) {
              const existingVoucher = await db.execute(sql`
              SELECT id FROM vouchers
              WHERE company_id = ${pair.targetId} AND voucher_number = ${deterministicNumber}
              LIMIT 1
            `);
              voucherId = pn(firstRow(existingVoucher)?.id);
            }

            const pendingTracks: Array<[string, number]> = [];
            await db.transaction(async (tx) => {
              if (!voucherId) {
                const insertedVoucher = await tx.execute(sql`
                INSERT INTO vouchers
                  (company_id, supplier_id, voucher_number, voucher_type, voucher_date, description,
                   total_amount, currency, source_module)
                VALUES
                  (${pair.targetId}, ${supplier.supplierId}, ${deterministicNumber}, 'Journal',
                   ${sourceContainer.import_date},
                   ${`GC Migration — Goods OTW for container ${sourceContainer.container_number}`},
                   ${money(invoiceTotal)}, 'USD', 'SP_MIGRATION')
                RETURNING id
              `);
                voucherId = pn(resultRows(insertedVoucher)[0].id);
                pendingTracks.push(["vouchers", voucherId]);
                rowsCreated++;
                summary.otwVouchersCreated++;
              } else {
                await tx.execute(sql`
                UPDATE vouchers
                SET supplier_id = ${supplier.supplierId},
                    voucher_date = ${sourceContainer.import_date},
                    total_amount = ${money(invoiceTotal)}
                WHERE id = ${voucherId} AND company_id = ${pair.targetId}
              `);
                summary.otwVouchersReused++;
              }

              const debitEntry = await tx.execute(sql`
              SELECT id FROM voucher_entries
              WHERE voucher_id = ${voucherId} AND ledger_account_id = ${pn(otwAssetAccount.id)}
              LIMIT 1
            `);
              if (!firstRow(debitEntry)) {
                const inserted = await tx.execute(sql`
                INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount, narration)
                VALUES (${voucherId}, ${pn(otwAssetAccount.id)}, ${money(invoiceTotal)}, '0.0000',
                        ${`Goods OTW — container ${sourceContainer.container_number}`})
                RETURNING id
              `);
                pendingTracks.push(["voucher_entries", pn(resultRows(inserted)[0].id)]);
                rowsCreated++;
              } else {
                await tx.execute(sql`
                UPDATE voucher_entries
                SET debit_amount = ${money(invoiceTotal)}, credit_amount = '0.0000',
                    narration = ${`Goods OTW — container ${sourceContainer.container_number}`}
                WHERE id = ${pn(resultRows(debitEntry)[0].id)}
              `);
              }

              const creditEntry = await tx.execute(sql`
              SELECT id FROM voucher_entries
              WHERE voucher_id = ${voucherId} AND ledger_account_id = ${pn(otwClearingAccount.id)}
              LIMIT 1
            `);
              if (!firstRow(creditEntry)) {
                const inserted = await tx.execute(sql`
                INSERT INTO voucher_entries
                  (voucher_id, ledger_account_id, supplier_id, debit_amount, credit_amount, narration)
                VALUES (${voucherId}, ${pn(otwClearingAccount.id)}, ${supplier.supplierId}, '0.0000',
                        ${money(invoiceTotal)}, ${`Goods OTW clearing — container ${sourceContainer.container_number}`})
                RETURNING id
              `);
                pendingTracks.push(["voucher_entries", pn(resultRows(inserted)[0].id)]);
                rowsCreated++;
              } else {
                await tx.execute(sql`
                UPDATE voucher_entries
                SET supplier_id = ${supplier.supplierId}, debit_amount = '0.0000',
                    credit_amount = ${money(invoiceTotal)},
                    narration = ${`Goods OTW clearing — container ${sourceContainer.container_number}`}
                WHERE id = ${pn(resultRows(creditEntry)[0].id)}
              `);
              }

              await tx.execute(sql`
              UPDATE sp_containers
              SET goods_otw_voucher_id = ${voucherId}, supplier_id = ${supplier.supplierId}
              WHERE id = ${spContainerId} AND company_id = ${pair.targetId}
            `);
            });
            for (const [tableName, rowId] of pendingTracks) await trackRow(runId, tableName, rowId);
          }
        }
      };
      await handleOpenContainer();

      const sourceLines = await getSourceContainerLines(sourceContainer, po);
      const verifySourceLines = async () => {
        if (sourceLines.rows.length === 0) {
          summary.linesUnresolved++;
          warnings.push(
            `Container ${sourceContainer.container_number}: no PO, offload-item, or usable container-summary line data was found.`
          );
        }
        for (const sourceLine of sourceLines.rows) {
          const sourceStockItemId = sourceLine.stock_item_id ? pn(sourceLine.stock_item_id) : null;
          const targetStockItemId = sourceStockItemId ? (stockItemMap.get(sourceStockItemId) ?? null) : null;
          if (sourceStockItemId && !targetStockItemId) {
            warnings.push(
              `Container ${sourceContainer.container_number}: stock item ${sourceStockItemId} has no target mapping.`
            );
          }
          const articleCode = String(sourceLine.article_code ?? sourceLine.description ?? `MIG-${sourceContainerId}`);
          const quantity = pn(sourceLine.quantity);
          const rate = pn(sourceLine.rate);
          const existingLine = await db.execute(sql`
          SELECT id FROM sp_container_lines
          WHERE company_id = ${pair.targetId}
            AND container_id = ${spContainerId}
            AND article_code = ${articleCode}
            AND qty = ${money(quantity)}
            AND unit_rate_usd = ${money(rate)}
          LIMIT 1
        `);
          if (firstRow(existingLine)) continue;

          const insertedLine = await db.execute(sql`
          INSERT INTO sp_container_lines
            (container_id, company_id, article_code, description, qty, unit_rate_usd, stock_item_id)
          VALUES
            (${spContainerId}, ${pair.targetId}, ${articleCode}, ${sourceLine.description ?? articleCode},
             ${money(quantity)}, ${money(rate)}, ${targetStockItemId})
          RETURNING id
        `);
          await trackRow(runId, "sp_container_lines", pn(resultRows(insertedLine)[0].id));
          rowsCreated++;
          summary.linesCreated++;
        }
      };
      await verifySourceLines();

      const chargeCandidates = await getContainerChargeCandidates(sourceContainer, po);
      const counts = await mapContainerCharges(chargeCandidates, {
        runId,
        sourceId: pair.sourceId,
        targetId: pair.targetId,
        sourceContainerId,
        spContainerId,
        sourceAccounts,
        targetAccounts,
      });
      rowsCreated += counts.created;
      summary.chargeMapped += counts.mapped;
      summary.chargeReview += counts.review;
      summary.chargeUnmapped += counts.unmapped;
    }
    return await containersFinish(res, runId, rowsCreated, warnings, summary);
  } catch (error) {
    return await containersFail(res, runId, pair, error);
  }
}
