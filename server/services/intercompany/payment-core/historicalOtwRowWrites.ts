import { and, eq } from "drizzle-orm";
import { containers, intercompanyRelationshipPolicies, poLineItems, purchaseOrders } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { postErpVoucherTx, type ErpVoucherLine } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { auditDigest } from "./cutoverAuditCore";
import { historicalPolicySnapshot } from "./historicalLifecyclePolicy";
import { defined } from "@shared/defined";
import type { OtwConversionContext, OtwOriginal, OtwRow, otwJournals } from "./historicalOtwRowChecks";

type Journals = ReturnType<typeof otwJournals>;
type OtwLink = { sourceLineId: number; destinationLineId: number; originalPoLineId: number };

export async function postOtwVouchersTx(ctx: OtwConversionContext, row: OtwRow, old: OtwOriginal, journals: Journals) {
  const { tx, actor, request, properties, asOf } = ctx;
  const destination = row.destinationCompanyId;
  const post = async (companyId: number, type: string, key: string, lines: ErpVoucherLine[]) => {
    const result = await postErpVoucherTx(tx, {
      companyId,
      voucherType: type,
      voucherDate: asOf,
      currency: "USD",
      description: "Historical at-cost OTW " + old.physical.containerNumber + " — " + key,
      source: { type: "properties-historical-otw-" + key, id: row.containerId },
      actor: { userId: actor.userId, username: actor.username, reason: request.reason },
      lines,
    });
    if (result.replayed) throw new Error("Historical OTW posting identity already exists");
    return result.voucher.id;
  };
  const release = await post(
    destination,
    "Journal",
    row.periodicEvidence ? "release-old-purchases" : "release-old-git",
    journals.erpRelease
  );
  const destinationVoucher = await post(destination, "Purchase", "destination", journals.destinationPurchase);
  const originalVoucher = await post(properties, "Purchase", "source-po", journals.sourcePurchase);
  const sale = await post(properties, "Sales", "sale", journals.sourceSale);
  const costVoucher = await post(properties, "Journal", "cost", journals.sourceCost);
  const postedVoucherIds = [release, destinationVoucher, originalVoucher, sale, costVoucher];
  return { release, destinationVoucher, originalVoucher, sale, costVoucher, postedVoucherIds };
}
export type OtwVouchers = Awaited<ReturnType<typeof postOtwVouchersTx>>;

// The same canonical container ID is moved, not duplicated. The supplier
// tracking-default trigger may replace three display fields: restore the
// original values and verify the full remaining record byte-for-byte.
export async function moveOtwContainerTx(
  tx: DbTransaction,
  row: OtwRow,
  old: OtwOriginal,
  owner: { properties: number; targetSupplierId: number }
) {
  const { properties, targetSupplierId } = owner;
  await assertTransactionCompanyScope(tx, properties);
  await tx
    .update(containers)
    .set({ companyId: properties, supplierId: targetSupplierId })
    .where(eq(containers.id, row.containerId));
  await tx
    .update(containers)
    .set({ shopName: old.physical.shopName, agent: old.physical.agent, dutyFee: old.physical.dutyFee })
    .where(eq(containers.id, row.containerId));
  const [moved] = await tx.select().from(containers).where(eq(containers.id, row.containerId));
  const unchangedPhysical = (p: typeof old.physical) => {
    const { companyId: _company, supplierId: _supplier, ...rest } = p;
    return rest;
  };
  if (
    !moved ||
    moved.companyId !== properties ||
    moved.supplierId !== targetSupplierId ||
    auditDigest(unchangedPhysical(old.physical)) !== auditDigest(unchangedPhysical(moved))
  )
    throw new Error("Container tracking or original operational evidence changed");
}

// Historical freight was credited in its original owner's voucher. Keep
// that immutable evidence in the manifest; the linked resale has no new
// separate freight payment and must not carry another tenant's account ID.
const resaleFreight = () => ({ freightPaidBy: "supplier", freightOwnAccountId: null, freightParentAccountId: null });

export async function copyOtwSourcePoTx(
  tx: DbTransaction,
  row: OtwRow,
  old: OtwOriginal,
  target: { properties: number; targetSupplierId: number; voucherId: number; sourceStock: Map<number, number> }
) {
  const { id: _poId, createdAt: _created, ...fields } = old.po;
  const [sourcePo] = await tx
    .insert(purchaseOrders)
    .values({
      ...fields,
      ...resaleFreight(),
      poNumber: defined(row.sourcePoNumber, "source PO number"),
      companyId: target.properties,
      supplierId: target.targetSupplierId,
      voucherId: target.voucherId,
    })
    .returning();
  const links: OtwLink[] = [];
  for (const line of old.originalLines) {
    const { id, createdAt: _createdLine, ...lineFields } = line;
    const stockItemId = target.sourceStock.get(id);
    if (!stockItemId) throw new Error("Original stock line is unmapped");
    const [inserted] = await tx
      .insert(poLineItems)
      .values({ ...lineFields, poId: sourcePo.id, stockItemId })
      .returning({ id: poLineItems.id });
    links.push({ sourceLineId: inserted.id, destinationLineId: id, originalPoLineId: id });
  }
  return { sourcePo, links };
}

export async function preserveOtwDestinationPoTx(
  tx: DbTransaction,
  old: OtwOriginal,
  destination: number,
  update: { supplierId: number; voucherId: number }
) {
  await assertTransactionCompanyScope(tx, destination);
  const [destinationPo] = await tx
    .update(purchaseOrders)
    .set({ ...resaleFreight(), supplierId: update.supplierId, voucherId: update.voucherId })
    .where(and(eq(purchaseOrders.id, old.po.id), eq(purchaseOrders.companyId, destination)))
    .returning();
  if (!destinationPo) throw new Error("Original ERP destination PO could not be preserved");
  return destinationPo;
}

export function otwManifest(input: {
  ctx: OtwConversionContext;
  row: OtwRow;
  old: OtwOriginal;
  policy: typeof intercompanyRelationshipPolicies.$inferSelect;
  vouchers: OtwVouchers;
  evidence: { cost: string; confirmation: NonNullable<OtwRow["confirmation"]>; historyDigest: string };
  pos: { sourcePo: typeof purchaseOrders.$inferSelect; destinationPoId: number; links: OtwLink[] };
}) {
  const { ctx, row, old, policy, vouchers, evidence, pos } = input;
  return {
    version: "historical-po-source-manifest-v2",
    accountingPolicy: historicalPolicySnapshot(policy),
    destinationPurchaseVoucherId: vouchers.destinationVoucher,
    sourcePurchaseVoucherId: vouchers.originalVoucher,
    sourceSaleVoucherId: vouchers.sale,
    sourceCostVoucherId: vouchers.costVoucher,
    originalReleaseVoucherId: vouchers.release,
    baselineDigest: ctx.baseline.digest,
    planDigest: ctx.planDigest,
    container: old.physical,
    originalPo: old.po,
    originalLines: old.originalLines,
    capitalization: row.capitalization,
    periodicEvidence: row.periodicEvidence,
    stockMapping: row.stock,
    confirmedLandedCost: evidence.cost,
    chargeEvidence: evidence.confirmation.evidence,
    parentProof: evidence.confirmation.parentProof ?? null,
    supplierHistoryDigest: evidence.historyDigest,
    sourcePoId: pos.sourcePo.id,
    sourcePoNumber: pos.sourcePo.poNumber,
    destinationPoId: pos.destinationPoId,
    lineLinks: pos.links,
    postedVoucherIds: vouchers.postedVoucherIds,
  };
}
