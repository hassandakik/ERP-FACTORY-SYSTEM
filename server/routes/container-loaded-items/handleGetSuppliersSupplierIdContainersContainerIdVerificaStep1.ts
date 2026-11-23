// Extracted from ./registerContainerLoadedItemReportRoutesPart2.ts
import type { Request, Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../../db";
import { parseId, parseOptionalId } from "../../lib/parseId";
import { buildAliasMap, resolveBarcode } from "../helpers/proformaBarcodeHelpers";
import {
  containers,
  supplierContainerLoadedItems,
  supplierProformaLines,
  supplierProformas,
  suppliers,
} from "@shared/schema";
import { verifyContainerOwnership } from "./_helpers";
import { toMoney } from "../../lib/money";
import { diff, times } from "./reportsTimes";

export async function handleGetSuppliersSupplierIdContainersContainerIdVerificaStep1(req: Request, res: Response) {
  const companyId = req.session.currentCompanyId;
  if (!companyId) return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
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
  if (!proforma) return { done: true as const, value: res.status(404).json({ message: "Proforma not found" }) };

  const [container] = await db.select().from(containers).where(eq(containers.id, containerId));
  const [supplier] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));

  const proformaLinesList = await db
    .select()
    .from(supplierProformaLines)
    .where(eq(supplierProformaLines.proformaId, proformaId));
  const loadedItemsList = await db
    .select()
    .from(supplierContainerLoadedItems)
    .where(eq(supplierContainerLoadedItems.containerId, containerId));

  const { map: aliasMap } = await buildAliasMap(companyId);

  const proformaByBarcode = new Map();
  for (const line of proformaLinesList) {
    const bc = resolveBarcode((line.barcode || "").trim(), aliasMap);
    if (proformaByBarcode.has(bc)) {
      proformaByBarcode.get(bc).qty += line.qty;
    } else {
      proformaByBarcode.set(bc, {
        ...line,
        qty: line.qty,
        weightPerBale: toMoney(line.weightPerBale).toNumber(),
        pricePerBale: toMoney(line.pricePerBale).toNumber(),
      });
    }
  }
  const loadedByBarcode = new Map();
  for (const item of loadedItemsList) {
    const bc = resolveBarcode((item.barcode || "").trim(), aliasMap);
    if (loadedByBarcode.has(bc)) {
      loadedByBarcode.get(bc).qty += item.qty;
    } else {
      loadedByBarcode.set(bc, {
        ...item,
        qty: item.qty,
        weightPerBale: toMoney(item.weightPerBale).toNumber(),
        pricePerBale: toMoney(item.pricePerBale).toNumber(),
      });
    }
  }

  const allBarcodes = new Set([...proformaByBarcode.keys(), ...loadedByBarcode.keys()]);
  const overloaded = [];
  const lessLoaded = [];
  const notRequested = [];
  const priceDiffs = [];
  const fullComparison = [];

  for (const barcode of allBarcodes) {
    const exp = proformaByBarcode.get(barcode);
    const loaded = loadedByBarcode.get(barcode);
    const expectedQty = exp?.qty || 0;
    const loadedQty = loaded?.qty || 0;
    const expPrice = exp?.pricePerBale || 0;
    const loadPrice = loaded?.pricePerBale || 0;
    const expWeight = exp?.weightPerBale || 0;
    const loadWeight = loaded?.weightPerBale || expWeight;
    const itemName = exp?.itemName || loaded?.itemName || barcode;
    const loadedWeightTotal = times(loadedQty, loadWeight);
    const expectedWeightTotal = times(expectedQty, expWeight);
    const loadedValueTotal = times(loadedQty, loadPrice || expPrice);
    const expectedValueTotal = times(expectedQty, expPrice);
    const qtyDiff = loadedQty - expectedQty;

    let status = "OK";
    if (expectedQty === 0 && loadedQty > 0) status = "NOT REQUESTED";
    else if (expectedQty > 0 && loadedQty === 0) status = "MISSING";
    else if (loadedQty > expectedQty) status = "OVERLOADED";
    else if (loadedQty < expectedQty) status = "SHORT";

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
    if (expPrice && loadPrice && Math.abs(diff(loadPrice, expPrice)) >= 0.01) {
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
