import { standardDebit, updateOwnFreightEntries } from "../../../services/containers/accounting/syncVoucherEntries";
import { planVoucherFreight, planParentEntries } from "./syncVoucherPlan";
/**
 * containerAccountingRoutes: ContainerSyncVoucher endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { validateRequest } from "../../../lib/validateRequest";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { requireAuth, requireNonPOS } from "../../../auth";
import { vouchers, voucherEntries, suppliers } from "@shared/schema";
import { eq, inArray } from "drizzle-orm";
import { syncIntercoParentVoucher } from "../containerHelpers";
import { usdLineAmounts } from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { editPostedFactoryVoucherTx } from "../../../services/factory/factoryVoucherCorrection";
import { failSyncVoucher, finishSyncVoucher, syncVoucherInput, syncVoucherStep1 } from "./sync-voucherSteps";
import { defined } from "@shared/defined";

export function registerContainerSyncVoucherRoutes(app: Express) {
  app.post(
    "/api/containers/:id/sync-voucher",
    requireAuth,
    requireNonPOS,
    validateRequest(syncVoucherInput),
    async (req, res) => {
      try {
        const step1 = await syncVoucherStep1(req, res);
        if (step1.done) return step1.value;
        const { companyId, container, pos, parentCompanyId, skipped, errors } = step1;
        let updatedLocalVouchers = 0;
        let updatedParentVouchers = 0;
        for (const po of pos) {
          const plan = planVoucherFreight(po);
          const {
            poTotal,
            poIntercoTotal,
            poFreight,
            poFreightParentAccountId,
            hasParentFreight,
            hasOwnFreight,
            freightAccountId,
            poLocalTotal,
          } = plan;

          if (poTotal.lte(0)) {
            skipped.push(`PO ${po.poNumber}: total is 0`);
            continue;
          }

          // Fix the purchase voucher linked directly to the PO
          if (po.voucherId) {
            const poVoucherId = po.voucherId;
            await db.transaction((tx) =>
              editPostedFactoryVoucherTx(
                tx,
                {
                  companyId: po.companyId,
                  voucherIds: [poVoucherId],
                  reason: "container-sync-voucher",
                  actor: { userId: req.session.userId, username: req.session.username },
                },
                async () => {
                  await tx
                    .update(vouchers)
                    .set({ totalAmount: poLocalTotal.toFixed(2) })
                    .where(eq(vouchers.id, poVoucherId));

                  // Also update the description to use the current container number
                  const [voucherRow] = await tx
                    .select({ id: vouchers.id, description: vouchers.description })
                    .from(vouchers)
                    .where(eq(vouchers.id, poVoucherId))
                    .limit(1);
                  if (voucherRow && po.supplierId) {
                    const [sup] = await tx
                      .select({ legalName: suppliers.legalName })
                      .from(suppliers)
                      .where(eq(suppliers.id, po.supplierId))
                      .limit(1);
                    const expectedDesc = [container.containerNumber, sup?.legalName].filter(Boolean).join(" ");
                    if (voucherRow.description && !voucherRow.description.includes(container.containerNumber)) {
                      await tx
                        .update(vouchers)
                        .set({ description: expectedDesc })
                        .where(eq(vouchers.id, voucherRow.id));
                    }
                  }

                  const entries = await tx
                    .select()
                    .from(voucherEntries)
                    .where(eq(voucherEntries.voucherId, poVoucherId));

                  if (hasParentFreight && poFreightParentAccountId) {
                    // Parent-paid freight: child's voucher must NEVER reference the parent's
                    // freightParentAccountId. Correct structure:
                    //   DR Purchases (intercoTotal — goods)
                    //   DR Purchases (freight — same account)
                    //   CR parentCreditAccountId (grossTotal — full intercompany payable)
                    //
                    // Strategy: locate the single parent-credit CR entry to preserve, then
                    // DELETE everything else and rebuild DR entries fresh so a previously
                    // bad sync (with double DRs) cannot leave stale entries behind.
                    const syncChildPosting = async () => {
                      const childSettings = await storage.getCompanySettings(po.companyId);
                      const parentCreditAcctId = childSettings?.parentCreditAccountId ?? null;

                      const { parentCreditEntryId, purchasesAcctId, toDeleteIds } = planParentEntries(
                        entries,
                        parentCreditAcctId,
                        poFreightParentAccountId
                      );

                      // Delete all stale entries in one shot
                      if (toDeleteIds.length > 0) {
                        await tx.delete(voucherEntries).where(inArray(voucherEntries.id, toDeleteIds));
                      }

                      // Update or insert the parent credit CR (grossTotal)
                      if (parentCreditEntryId !== null) {
                        await tx
                          .update(voucherEntries)
                          .set(usdLineAmounts(0, poTotal.toFixed(2)))
                          .where(eq(voucherEntries.id, parentCreditEntryId));
                      } else if (parentCreditAcctId) {
                        await tx.insert(voucherEntries).values({
                          voucherId: poVoucherId,
                          ledgerAccountId: parentCreditAcctId,
                          ...usdLineAmounts(0, poTotal.toFixed(2)),
                          narration: `PO ${po.poNumber} - Credit to parent`,
                        });
                      }

                      // Re-insert goods DR + freight DR fresh
                      if (purchasesAcctId) {
                        await tx.insert(voucherEntries).values([
                          {
                            voucherId: poVoucherId,
                            ledgerAccountId: purchasesAcctId,
                            ...usdLineAmounts(poIntercoTotal.toFixed(2), 0),
                            narration: `${po.poNumber}`,
                          },
                          {
                            voucherId: poVoucherId,
                            ledgerAccountId: purchasesAcctId,
                            ...usdLineAmounts(poFreight.toFixed(2), 0),
                            narration: `Freight - ${po.poNumber}${container.containerNumber ? ` (${container.containerNumber})` : ""}`,
                          },
                        ]);
                      }
                    };
                    await syncChildPosting();
                  } else if (hasOwnFreight) {
                    // Own-paid freight: DR Purchases (intercoTotal) + DR FreightOwnAccount (freight)
                    //                   CR Supplier (intercoTotal) + CR FreightOwnAccount (freight)
                    // Identify freight CR entry by ledgerAccountId = freightAccountId (own)
                    const postPurchases = async () => {
                      const { purchasesAcctId, freightCrFound } = await updateOwnFreightEntries(tx, entries, plan);
                      // If no freight CR entry exists yet, add the freight pair
                      if (!freightCrFound && purchasesAcctId) {
                        await tx.insert(voucherEntries).values([
                          {
                            voucherId: poVoucherId,
                            ledgerAccountId: purchasesAcctId,
                            ...usdLineAmounts(poFreight.toFixed(2), 0),
                            narration: `Freight - ${po.poNumber}${container.containerNumber ? ` (${container.containerNumber})` : ""}`,
                          },
                          {
                            voucherId: poVoucherId,
                            ledgerAccountId: freightAccountId,
                            ...usdLineAmounts(0, poFreight.toFixed(2)),
                            narration: `Freight - ${po.poNumber}${container.containerNumber ? ` (${container.containerNumber})` : ""}`,
                          },
                        ]);
                      }
                    };
                    await postPurchases();
                  } else {
                    // Standard: update all entries to poLocalTotal
                    const syncEntries = async () => {
                      for (const entry of entries) {
                        if (standardDebit(entry)) {
                          await tx
                            .update(voucherEntries)
                            .set(usdLineAmounts(poLocalTotal.toFixed(2), 0))
                            .where(eq(voucherEntries.id, entry.id));
                        } else {
                          await tx
                            .update(voucherEntries)
                            .set(usdLineAmounts(0, poLocalTotal.toFixed(2)))
                            .where(eq(voucherEntries.id, entry.id));
                        }
                      }
                    };
                    await syncEntries();
                  }
                }
              )
            );
            updatedLocalVouchers++;
          }

          // Fix the INTERCO-PARENT voucher in the parent company
          const syncParentPosting = async () => {
            if (parentCompanyId && po.companyId !== parentCompanyId) {
              const svResult = await syncIntercoParentVoucher(
                db,
                po.poNumber,
                poTotal,
                container.containerNumber,
                hasParentFreight
                  ? {
                      freightAmount: poFreight,
                      freightParentAccountId: defined(poFreightParentAccountId, "parent freight account"),
                      subsidiaryCompanyId: po.companyId,
                    }
                  : undefined
              );
              if (svResult.updated) {
                updatedParentVouchers++;
              } else if (!svResult.found) {
                skipped.push(`PO ${po.poNumber}: no INTERCO-PARENT voucher found`);
              }
            }
          };
          await syncParentPosting();
        }
        await finishSyncVoucher(res, { companyId, pos, updatedLocalVouchers, updatedParentVouchers, skipped, errors });
      } catch (error: unknown) {
        failSyncVoucher(res, error);
      }
    }
  );
  // Auto-generate the next available PO number for the current company.
  // Format: PO-{YYYY}-{NNN} — scans existing PO numbers and returns the next
  // unused sequence so every new PO gets a unique, trackable identifier.
}
