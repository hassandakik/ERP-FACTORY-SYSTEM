import { db, type DbTransaction } from "../../../db";
import { and, eq, sql } from "drizzle-orm";
import { companies, factoryDispatchTripExports, userCompanyRoles } from "@shared/schema";
import { getAccessibleCompanyIds } from "../../../security/companyAccessBoundary";
import { withinTrustedPair } from "../getTradingSetup";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import type { VerifiedFactoryExport } from "../../../routes/import/factoryDispatchPoImportReceipt";
import {
  loadPostedTripPoSourceTx,
  findTripPoExportTx,
} from "../../factory/customer-orders/loadingDispatchPoExportData";
import {
  buildTripPoExport,
  TRIP_PO_CHARGE_KEYS,
  type TripPoExportChoice,
} from "../../factory/customer-orders/loading-dispatch-po-export-model/loadingDispatchPoExportModel";
import { toMoney } from "../../../lib/money";
import type { FactoryTripPoIdentity } from "../../../routes/import/factoryDispatchPoImportGuard";
import type { PoImportPreviewContainer } from "../../../routes/import/po-import-preview";
import { purchasingEnrollment, PropertiesPurchasingRequired } from "../propertiesPurchasingPolicy";
import {
  pinVerifiedFactoryImportLines,
  type VerifiedFactoryImportManifest,
} from "../../../routes/import/verifiedFactoryImportManifest";
import { hasVerifiedFactoryImportAuthorization } from "../../../routes/import/verifiedFactoryImportAuthorization";
import { canAuthorizeVerifiedFactoryImport } from "../../../routes/import/verifiedFactoryImportRolePolicy";

/** The ordinary importer only proves that the FD strings are well formed.
 * Once enrolled, require the actual immutable Factory export, live posted
 * revision, exact articles/quantity/rates/charges and explicit Factory access.
 * This does not grant a second company's membership to the caller.
 */
export interface VerifiedFactoryOriginInput {
  erpCompanyId: number;
  userId: string;
  username: string;
  identity: FactoryTripPoIdentity;
  supplier: { companyId: number; code: string };
  container: PoImportPreviewContainer;
  freightPaidBy: string;
  freightParentAccountId: number | null;
  resolvedItems: readonly { index: number; stockItemId: number }[];
}

/** Verify and write under one serializable transaction, holding Factory
 * order/dispatch/financial locks until the exact ERP purchase commits. */
export async function withVerifiedFactoryOriginForEnrollment<T>(
  input: VerifiedFactoryOriginInput,
  write: (
    tx: DbTransaction,
    verified: VerifiedFactoryExport,
    names: ReadonlyMap<string, string>,
    effectiveDate: string
  ) => Promise<T>
): Promise<T> {
  const fail = () => {
    throw new PropertiesPurchasingRequired(
      "Factory receipt exception requires the original posted Factory export, exact invoice, a local ERP supplier and privileged access to both ERP and the exporting Factory."
    );
  };
  const { identity, supplier } = input;
  if (
    supplier.companyId !== input.erpCompanyId ||
    input.freightPaidBy !== "supplier" ||
    input.freightParentAccountId !== null ||
    !input.userId
  )
    return fail();
  if (!(await hasVerifiedFactoryImportAuthorization(input.userId, input.erpCompanyId, identity.factoryCompanyId)))
    return fail();
  const allowed = await getAccessibleCompanyIds(input.userId);
  if (
    !allowed.has(identity.factoryCompanyId) ||
    !allowed.has(input.erpCompanyId) ||
    identity.factoryCompanyId === input.erpCompanyId
  )
    return fail();
  return withinTrustedPair(input.erpCompanyId, [identity.factoryCompanyId], () =>
    db.transaction(
      async (tx) => {
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext('properties-verified-factory-import'),${input.erpCompanyId})`
        );
        await assertTransactionCompanyScope(tx, input.erpCompanyId);
        const enrollment = await lockedEnrollmentTx(tx, input);
        if (!enrollment) return fail();
        const verified = await loadMatchingExportTx(tx, input);
        if (!verified) return fail();
        const { prior, exact } = verified;
        const manifest = pinnedManifest(exact, input);
        if (!manifest) return fail();
        const names = new Map(exact.rows.map((row) => [row.Item_Barcode, row.Item_Name]));
        return write(
          tx,
          {
            exportId: prior.id,
            exportFingerprint: prior.exportFingerprint,
            sourceFingerprint: prior.sourceFingerprint,
            manifest,
          },
          names,
          enrollment.effectiveDate
        );
      },
      { isolationLevel: "serializable" }
    )
  );
}

type PostedExport = ReturnType<typeof buildTripPoExport>;

/** Rechecks the caller's roles and the factory company under row locks; the enrollment, or null when refused. */
async function lockedEnrollmentTx(tx: DbTransaction, input: VerifiedFactoryOriginInput) {
  const { factoryCompanyId } = input.identity;
  // Recheck and lock canonical role rows inside the purchase transaction.
  const roles = await tx
    .select({ companyId: userCompanyRoles.companyId, role: userCompanyRoles.role })
    .from(userCompanyRoles)
    .where(eq(userCompanyRoles.userId, input.userId))
    .orderBy(userCompanyRoles.companyId)
    .for("share");
  if (!canAuthorizeVerifiedFactoryImport(roles, input.erpCompanyId, factoryCompanyId)) return null;
  const enrollment = await purchasingEnrollment(input.erpCompanyId, tx);
  if (!enrollment) return null;
  const [factory] = await tx
    .select({ id: companies.id, type: companies.companyType, active: companies.active })
    .from(companies)
    .where(eq(companies.id, factoryCompanyId))
    .for("share");
  if (!factory?.active || !["factory", "factory_v2"].includes(factory.type)) return null;
  return enrollment;
}

/** The saved export and its rebuilt invoice, or null unless both match the posted trip and the import exactly. */
async function loadMatchingExportTx(tx: DbTransaction, input: VerifiedFactoryOriginInput) {
  const { identity, container, supplier } = input;
  const scope = {
    companyId: identity.factoryCompanyId,
    orderId: identity.factoryOrderId,
    dispatchId: identity.factoryDispatchId,
    userId: input.userId,
    username: input.username,
  };
  const source = await loadPostedTripPoSourceTx(tx, scope, true);
  const prior = await findTripPoExportTx(tx, scope, source.financialId);
  if (!prior || !matchesPostedTrip(prior, source, identity, supplier.code)) return null;
  if (!(await exportTargetsCompanyTx(tx, prior.id, identity.factoryCompanyId, input.erpCompanyId))) return null;
  const { rates, charges } = prior.preview;
  if (!Array.isArray(rates) || !charges || typeof charges !== "object" || Array.isArray(charges)) return null;
  const choice = { supplierCode: prior.supplierCode, rates, charges } as TripPoExportChoice;
  const exact = buildTripPoExport(source, choice);
  const matches =
    matchesExportTotals(exact, prior.exportFingerprint, container) &&
    matchesExportLines(exact, container) &&
    matchesExportCharges(exact, container);
  return matches ? { prior, exact } : null;
}

/** Locks the export row; true when it was made for this ERP company or for no company in particular. */
async function exportTargetsCompanyTx(
  tx: DbTransaction,
  exportId: number,
  factoryCompanyId: number,
  erpCompanyId: number
): Promise<boolean> {
  const [exported] = await tx
    .select({ target: factoryDispatchTripExports.targetErpCompanyId })
    .from(factoryDispatchTripExports)
    .where(and(eq(factoryDispatchTripExports.id, exportId), eq(factoryDispatchTripExports.companyId, factoryCompanyId)))
    .for("share");
  return Boolean(exported) && (exported.target === null || exported.target === erpCompanyId);
}

/** The exact lines and totals the purchase must be written with, or null when a line does not pin. */
function pinnedManifest(exact: PostedExport, input: VerifiedFactoryOriginInput): VerifiedFactoryImportManifest | null {
  const exportedLines = exact.rows.map((row) => ({
    articleCode: row.Item_Barcode,
    quantity: row.Quantity,
    rate: toMoney(row.Rate).toFixed(2),
    lineTotal: toMoney(row.Rate).times(row.Quantity).toFixed(2),
  }));
  const lines = pinVerifiedFactoryImportLines(exportedLines, input.container.items, input.resolvedItems);
  if (!lines) return null;
  return {
    version: 1,
    lines,
    goodsTotal: exact.erpGoodsTotal,
    chargesTotal: exact.erpChargesTotal,
    invoiceTotal: exact.erpSupplierInvoiceTotal,
    charges: exact.charges,
  };
}

function matchesExportTotals(exact: PostedExport, fingerprint: string, container: PoImportPreviewContainer) {
  if (
    exact.exportFingerprint !== fingerprint ||
    exact.rows.length !== container.items.length ||
    !toMoney(exact.erpGoodsTotal).eq(toMoney(container.itemsTotal).toDecimalPlaces(2)) ||
    !toMoney(exact.erpChargesTotal).eq(toMoney(container.chargesTotal).toDecimalPlaces(2)) ||
    !toMoney(exact.erpSupplierInvoiceTotal).eq(toMoney(container.grandTotal).toDecimalPlaces(2))
  )
    return false;
  return true;
}

function matchesExportLines(exact: PostedExport, container: PoImportPreviewContainer) {
  const articles = new Map(exact.rows.map((row) => [row.Item_Barcode, row]));
  for (const line of container.items) {
    const expected = articles.get(line.barcode);
    if (
      !expected ||
      line.poNumber !== expected.PO_Number ||
      line.currency?.toUpperCase() !== "USD" ||
      line.quantity !== expected.Quantity ||
      !toMoney(line.rate).eq(toMoney(expected.Rate)) ||
      !toMoney(line.lineTotal).toDecimalPlaces(2).eq(toMoney(expected.Rate).times(expected.Quantity))
    )
      return false;
    articles.delete(line.barcode);
  }
  return articles.size === 0;
}

function matchesExportCharges(exact: PostedExport, container: PoImportPreviewContainer) {
  if (
    TRIP_PO_CHARGE_KEYS.some(
      (key) =>
        !toMoney(container.charges[key] ?? 0)
          .toDecimalPlaces(2)
          .eq(toMoney(exact.charges[key]))
    ) ||
    !toMoney(container.charges.otherCharges ?? 0).isZero()
  )
    return false;
  return true;
}

function matchesPostedTrip(
  prior: NonNullable<Awaited<ReturnType<typeof findTripPoExportTx>>>,
  source: Awaited<ReturnType<typeof loadPostedTripPoSourceTx>>,
  identity: FactoryTripPoIdentity,
  supplierCode: string
) {
  return (
    prior.revision === source.revision &&
    prior.sourceFingerprint === source.sourceFingerprint &&
    prior.supplierCode === supplierCode &&
    prior.poNumber === identity.poNumber &&
    prior.containerNumber === identity.containerNumber
  );
}
