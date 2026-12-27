// Extracted from ./registerContainerVerificationExportRoutes.ts
import type { Request, Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../../db";
import { parseId, parseOptionalId } from "../../lib/parseId";
import { buildAliasMap } from "../../services/helpers/proformaBarcodeHelpers";
import { containers, supplierProformaLines, supplierProformas, suppliers } from "@shared/schema";
import { verifyContainerOwnership } from "../../services/container-loaded-items/_helpers";
import { readVerificationLoadedItems } from "../../services/containers/containerItemsSource";
import { diff, times } from "./reportsTimes";
import { readVerificationDestinationCodes } from "../../services/container-loaded-items/readVerificationDestinationCodes";
import { compareProformaToLoaded } from "./verificationComparison";
import { apiError } from "@shared/i18n/serverMessages";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

const EXPORT_STATUS = {
  LOADED_NOT_IN_PROFORMA: "NOT REQUESTED",
  MISSING_FROM_LOADED: "MISSING",
  OVER_LOADED: "OVERLOADED",
  UNDER_LOADED: "SHORT",
  MATCH: "OK",
} as const;

export async function loadVerificationExportData(req: Request, res: Response) {
  const companyId = req.session.currentCompanyId;
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };
  const supplierId = parseId(req.params.supplierId);
  if (supplierId === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  const containerId = parseId(req.params.containerId);
  if (containerId === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  const proformaId = parseOptionalId(req.query.proformaId);
  if (!proformaId) return { done: true as const, value: res.status(400).json({ message: "proformaId required" }) };

  if (!(await verifyContainerOwnership(containerId, companyId)))
    return { done: true as const, value: res.status(403).json({ message: "Access denied" }) };

  const [proforma] = await db
    .select()
    .from(supplierProformas)
    .where(
      and(
        eq(supplierProformas.id, proformaId),
        sql`(${supplierProformas.companyId} = ${companyId} OR (${supplierProformas.destinationCompanyId} = ${companyId} AND EXISTS (SELECT 1 FROM companies child WHERE child.id = ${companyId} AND child.parent_company_id = ${supplierProformas.companyId})))`
      )
    );
  if (!proforma) return { done: true as const, value: res.status(404).json(apiError("PROFORMA_NOT_FOUND")) };

  const [container] = await db.select().from(containers).where(eq(containers.id, containerId));
  const [supplier] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));

  const comparison = await loadComparison(proformaId, containerId, companyId, proforma);

  const { overloaded, lessLoaded, notRequested, priceDiffs, fullComparison } = buildComparisonRows(comparison);
  return {
    done: false as const,
    supplierId,
    containerId,
    proforma,
    container,
    supplier,
    overloaded,
    lessLoaded,
    notRequested,
    priceDiffs,
    fullComparison,
  };
}

function buildComparisonRows(comparison: Awaited<ReturnType<typeof loadComparison>>) {
  const overloaded = [];
  const lessLoaded = [];
  const notRequested = [];
  const priceDiffs = [];
  const fullComparison = [];

  for (const row of comparison) {
    const { barcode, itemName, expectedQty, loadedQty, expectedWeightTotal, loadedWeightTotal } = row;
    const expPrice = row.expectedPricePerBale;
    const loadPrice = row.loadedPricePerBale;
    const expWeight = row.expectedWeightPerBale;
    const loadWeight = row.loadedWeightPerBale || expWeight;
    const loadedValueTotal = row.loadedTotalValue;
    const expectedValueTotal = row.expectedTotalValue;
    const qtyDiff = loadedQty - expectedQty;

    const status = EXPORT_STATUS[row.statusQty];

    fullComparison.push({
      barcode,
      itemName,
      expectedQty,
      loadedQty,
      qtyDiff,
      expPrice,
      loadPrice,
      priceDiff: diff(loadPrice, expPrice),
      expWeight,
      loadWeight,
      expectedWeightTotal,
      loadedWeightTotal,
      expectedValueTotal,
      loadedValueTotal,
      status,
    });

    if (expectedQty === 0 && loadedQty > 0) {
      notRequested.push({
        barcode,
        itemName,
        qty: loadedQty,
        totalWeight: loadedWeightTotal,
        totalValue: loadedValueTotal,
      });
    } else if (loadedQty > expectedQty) {
      overloaded.push({
        barcode,
        itemName,
        qty: loadedQty,
        expectedQty,
        excess: loadedQty - expectedQty,
        totalWeight: loadedWeightTotal,
        totalValue: loadedValueTotal,
      });
    } else if (loadedQty < expectedQty) {
      lessLoaded.push({
        barcode,
        itemName,
        qty: loadedQty,
        expectedQty,
        short: expectedQty - loadedQty,
        totalWeight: loadedWeightTotal,
        totalValue: loadedValueTotal,
      });
    }
    if (row.priceStatus === "PRICE_DIFF") {
      priceDiffs.push({
        barcode,
        itemName,
        proformaPrice: expPrice,
        loadedPrice: loadPrice,
        diff: diff(loadPrice, expPrice),
        qty: loadedQty,
        totalDiff: times(loadedQty, diff(loadPrice, expPrice)),
      });
    }
  }
  return { overloaded, lessLoaded, notRequested, priceDiffs, fullComparison };
}

async function loadComparison(
  proformaId: number,
  containerId: number,
  companyId: number,
  proforma: {
    id: number;
    companyId: number;
    supplierId: number;
    reference: string;
    notes: string | null;
    isStarred: boolean;
    destinationCompanyId: number | null;
    createdAt: Date;
    updatedAt: Date;
  }
) {
  const proformaLinesList = await db
    .select()
    .from(supplierProformaLines)
    .where(eq(supplierProformaLines.proformaId, proformaId));
  const loadedItemsList = await readVerificationLoadedItems(containerId, companyId);

  const { map: aliasMap, names: stockItemNames } = await buildAliasMap(companyId);

  const destinationCodes = await readVerificationDestinationCodes(
    containerId,
    companyId,
    proforma.destinationCompanyId,
    loadedItemsList
  );
  const comparison = compareProformaToLoaded({
    destinationCodes,
    proformaLines: proformaLinesList,
    loadedItems: loadedItemsList,
    aliasMap,
    stockItemNames,
  });
  return comparison;
}
