import { storage } from "../../../storage";
import { assertLegacyPurchasingRepairAllowed } from "../../../services/intercompany/propertiesPurchasingPolicy";
// Extracted from ./costing.ts
import type Decimal from "decimal.js";
import { eq } from "drizzle-orm";
import { containers, intercompanyPosConfigs, type PurchaseOrder } from "@shared/schema";
import { db } from "../../../db";
import { sumMoney, toMoney } from "../../../lib/money";
import { calcPoAmountsExact } from "../containerHelpers";

const CHARGE_FIELDS = ["freight", "surcharge", "fumigation", "documentCharges", "discount", "otherCharges"] as const;
type ChargeField = (typeof CHARGE_FIELDS)[number];

/**
 * Collect company IDs to process: always include the current company.
 * When the current company IS the parent, also include all subsidiaries so
 * their INTERCO-PARENT and INTERCO-FREIGHT vouchers are repaired too.
 */
export async function resolveCompanyIdsToProcess(companyId: number, parentCompanyId: number | null | undefined) {
  const companyIdsToProcess: number[] = [companyId];
  if (parentCompanyId && companyId === parentCompanyId) {
    const subsidiaryConfigs = await db
      .select({ sourceCompanyId: intercompanyPosConfigs.sourceCompanyId })
      .from(intercompanyPosConfigs)
      .where(eq(intercompanyPosConfigs.destCompanyId, parentCompanyId));
    for (const cfg of subsidiaryConfigs) {
      if (cfg.sourceCompanyId && !companyIdsToProcess.includes(cfg.sourceCompanyId)) {
        companyIdsToProcess.push(cfg.sourceCompanyId);
      }
    }
  }
  return companyIdsToProcess;
}

/**
 * Build a containerId → containerNumber map across ALL companies.
 * POs may reference containers owned by the parent company or another
 * entity — restricting by companyIdsToProcess causes
 * containerNumberMap.get(poContainerId) to return undefined, making
 * cNum fall back to String(containerId) and breaking the INTERCO
 * journal lookup in syncIntercoParentVoucher.
 */
export async function containerNumbersAcrossCompanies() {
  const allContainerRows = await db
    .select({ id: containers.id, containerNumber: containers.containerNumber })
    .from(containers);
  return new Map<number, string>(allContainerRows.map((c) => [c.id, c.containerNumber]));
}

/** Recalculate exact amounts. */
export function poExactAmounts(po: PurchaseOrder) {
  return calcPoAmountsExact({
    itemsTotal: po.itemsTotal,
    freight: po.freight,
    surcharge: po.surcharge,
    fumigation: po.fumigation,
    documentCharges: po.documentCharges,
    discount: po.discount,
    otherCharges: po.otherCharges,
    freightPaidBy: po.freightPaidBy,
  });
}

/** Resolve freight info from calcPoAmounts result. */
export function poFreightContext(
  po: PurchaseOrder,
  containerNumberMap: Map<number, string>,
  parentCompanyId: number | null | undefined
) {
  const poFreightPaidBy: string = po.freightPaidBy || "supplier";
  const poFreight = toMoney(po.freight);
  const poFreightParentAccountId: number | null = po.freightParentAccountId ? Number(po.freightParentAccountId) : null;
  const poFreightOwnAccountId: number | null = po.freightOwnAccountId ? Number(po.freightOwnAccountId) : null;
  const hasParentFreight = poFreightPaidBy === "parent" && poFreight.gt(0) && !!poFreightParentAccountId;
  const hasOwnFreight = poFreightPaidBy === "own" && poFreight.gt(0) && !!poFreightOwnAccountId;
  const hasEmbeddedFreight = hasParentFreight || hasOwnFreight;
  const freightAccountId = hasParentFreight ? poFreightParentAccountId : hasOwnFreight ? poFreightOwnAccountId : null;

  const poContainerId = po.containerId;
  const cNum = poContainerId ? (containerNumberMap.get(poContainerId) ?? String(poContainerId)) : String(po.id);
  const isSameCompanyPo = !parentCompanyId || po.companyId === parentCompanyId;
  return {
    poFreightPaidBy,
    poFreight,
    poFreightParentAccountId,
    hasParentFreight,
    hasOwnFreight,
    hasEmbeddedFreight,
    freightAccountId,
    cNum,
    isSameCompanyPo,
  };
}

/** Item and charge totals of one container across its POs. */
export function containerTotals(allPos: PurchaseOrder[], cid: PurchaseOrder["containerId"]) {
  const containerPos = allPos.filter((p) => p.containerId === cid);
  const sumField = (field: "itemsTotal" | ChargeField) => sumMoney(containerPos.map((p) => p[field]));
  const chargeSums = Object.fromEntries(CHARGE_FIELDS.map((f) => [f, sumField(f)])) as Record<ChargeField, Decimal>;
  const containerItemsTotal = sumField("itemsTotal");
  const containerChargesTotal = chargeSums.freight
    .plus(chargeSums.surcharge)
    .plus(chargeSums.fumigation)
    .plus(chargeSums.documentCharges)
    .minus(chargeSums.discount)
    .plus(chargeSums.otherCharges);
  const containerGrandTotal = containerItemsTotal.plus(containerChargesTotal);
  return { chargeSums, containerItemsTotal, containerChargesTotal, containerGrandTotal };
}

/** Aggregate each charge type across all POs for this container. */
export function summedContainerCharges(chargeSums: Record<ChargeField, Decimal>) {
  const summedCharges: { chargeType: string; amount: Decimal }[] = [
    { chargeType: "Freight", amount: chargeSums.freight },
    { chargeType: "Surcharge", amount: chargeSums.surcharge },
    { chargeType: "Fumigation", amount: chargeSums.fumigation },
    { chargeType: "Document Charges", amount: chargeSums.documentCharges },
    { chargeType: "Discount", amount: chargeSums.discount.negated() },
    { chargeType: "Other Charges", amount: chargeSums.otherCharges },
  ];
  return summedCharges;
}

/** The sync-all response body, keys in the order the endpoint has always returned them. */
export function syncAllVouchersResponse(
  poCounts: {
    scannedPOs: number;
    updatedLocalVouchers: number;
    updatedParentVouchers: number;
    updatedFreightVouchers: number;
  },
  totals: {
    scannedContainers: number;
    updatedContainerCharges: number;
    updatedContainers: number;
    skipped: string[];
    notFoundParentVouchers: string[];
    missingParentFreightAccount: string[];
    errors: string[];
  }
) {
  const { scannedPOs, updatedLocalVouchers, updatedParentVouchers, updatedFreightVouchers } = poCounts;
  const {
    scannedContainers,
    updatedContainerCharges,
    updatedContainers,
    skipped,
    notFoundParentVouchers,
    missingParentFreightAccount,
    errors,
  } = totals;
  return {
    scannedPOs,
    scannedContainers,
    updatedLocalVouchers,
    updatedParentVouchers,
    updatedFreightVouchers,
    updatedContainerCharges,
    updatedContainers,
    skipped,
    notFoundParentVouchers,
    missingParentFreightAccount,
    errors,
    message: `Scanned ${scannedPOs} POs. Updated ${updatedLocalVouchers} local vouchers, ${updatedParentVouchers} parent JVs, ${updatedContainers} container totals.`,
  };
}

export async function checkedParentCompany() {
  const parentCompanyId = await storage.getParentCompanyId();
  if (parentCompanyId) await assertLegacyPurchasingRepairAllowed([parentCompanyId]);
  return parentCompanyId;
}
