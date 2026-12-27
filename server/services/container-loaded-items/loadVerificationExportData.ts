import { eq } from "drizzle-orm";
import { db } from "../../db";
import { buildAliasMap } from "../helpers/proformaBarcodeHelpers";
import { supplierProformaLines } from "@shared/schema";
import { readVerificationLoadedItems } from "../containers/containerItemsSource";
import { diff, times } from "../../routes/container-loaded-items/reportsTimes";
import { readVerificationDestinationCodes } from "./readVerificationDestinationCodes";
import { compareProformaToLoaded } from "../../routes/container-loaded-items/verificationComparison";

const EXPORT_STATUS = {
  LOADED_NOT_IN_PROFORMA: "NOT REQUESTED",
  MISSING_FROM_LOADED: "MISSING",
  OVER_LOADED: "OVERLOADED",
  UNDER_LOADED: "SHORT",
  MATCH: "OK",
} as const;

export function buildComparisonRows(comparison: Awaited<ReturnType<typeof loadComparison>>) {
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

export async function loadComparison(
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
