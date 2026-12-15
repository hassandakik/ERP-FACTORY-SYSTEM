import { styleSpecializedWorkbook } from "@shared/universal-excel/specializedWorkbookStyle";
import { loadCompanyExcelAppearance } from "../../services/excelAppearanceSettings";
import { parseId } from "../../lib/parseId";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { getClientDate } from "../../lib/dateUtils";
import type { Express } from "express";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth, requireNonPOS } from "../../auth";
import {
  stockItems,
  containerOffloads,
  containerOffloadItems,
  poLineItems,
  containers,
  intercompanyTrades,
} from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";
import { hasIntercompanyTradesTable } from "../../lib/intercompanyTradeAvailability";
import { containerDetailVisibilityCondition } from "../../lib/containerDetailVisibilityCondition";
import { sumMoney, toMoney } from "../../lib/money";
import { createWorkbook, aoaToSheet, writeWorkbook } from "../../excelHelper";
import { canExportErpCosts } from "../../helpers/exportVisibility";
import { loadContainersExportDetails } from "../../storage/containers-store/loadContainersExportDetails";

export function registerContainerDocumentsRoutes(app: Express) {
  app.get("/api/containers/:id/export", requireAuth, requireNonPOS, async (req, res) => {
    try {
      if (!req.session.currentCompanyId) {
        return res.status(400).json({ message: "No company selected" });
      }

      const containerId = parseId(req.params.id);

      if (containerId === null) return res.status(400).json({ message: "Invalid id" });
      const companyId = req.session.currentCompanyId;
      // Match container detail visibility: an active destination may export its
      // own resale PO, never the Properties supplier or source-company costs.
      const hasTradeTable = await hasIntercompanyTradesTable();
      const [container] = await db
        .select()
        .from(containers)
        .where(containerDetailVisibilityCondition(containerId, companyId, hasTradeTable))
        .limit(1);
      if (!container) return res.status(404).json({ message: "Container not found" });

      const destinationView = container.companyId !== companyId;
      const companyPOs = await storage.getPurchaseOrdersByContainerForCompany(containerId, companyId);
      let purchaseOrders = companyPOs;
      if (destinationView) {
        const linked = await db
          .select({ destinationPoId: intercompanyTrades.destinationPoId })
          .from(intercompanyTrades)
          .where(
            and(
              eq(intercompanyTrades.physicalContainerId, containerId),
              eq(intercompanyTrades.sourceCompanyId, container.companyId),
              eq(intercompanyTrades.destinationCompanyId, companyId),
              eq(intercompanyTrades.state, "active")
            )
          )
          .limit(2);
        if (linked.length !== 1) {
          return res
            .status(linked.length > 1 ? 409 : 404)
            .json({
              message:
                linked.length > 1 ? "Container has ambiguous active linked purchase orders" : "Container not found",
            });
        }
        purchaseOrders = companyPOs.filter((po) => po.id === linked[0].destinationPoId);
        if (purchaseOrders.length !== 1) return res.status(404).json({ message: "Container not found" });
      }

      const supplier = destinationView
        ? await storage.getSupplierById(purchaseOrders[0].supplierId, companyId)
        : await storage.getSupplierById(container.supplierId);
      const includeCosts = await canExportErpCosts(req, "container_costs");

      // Batch-fetch all PO line items and offload items in parallel
      const poIds = purchaseOrders.map((po) => po.id);
      const [[offloadRecord], allPoLineItems] = await Promise.all([
        // Legacy offloads belong to the physical owner, not the destination.
        destinationView
          ? []
          : db
              .select()
              .from(containerOffloads)
              .where(eq(containerOffloads.containerId, containerId))
              .limit(1)
              .execute(),
        poIds.length > 0 ? db.select().from(poLineItems).where(inArray(poLineItems.poId, poIds)).execute() : [],
      ]);

      const poStockIds = [...new Set(allPoLineItems.map((li) => li.stockItemId).filter(Boolean) as number[])];
      const [offloadItems, poStockRows] = await Promise.all([
        offloadRecord
          ? db
              .select()
              .from(containerOffloadItems)
              .where(eq(containerOffloadItems.offloadId, offloadRecord.id))
              .execute()
          : [],
        poStockIds.length > 0
          ? db
              .select({ id: stockItems.id, code: stockItems.code, name: stockItems.name })
              .from(stockItems)
              .where(
                and(
                  inArray(stockItems.id, poStockIds),
                  destinationView ? eq(stockItems.companyId, companyId) : undefined
                )
              )
              .execute()
          : [],
      ]);

      const offloadStockIds = [...new Set(offloadItems.map((i) => i.stockItemId).filter(Boolean) as number[])];
      const offloadStockRows =
        offloadStockIds.length > 0
          ? await db
              .select({ id: stockItems.id, code: stockItems.code, name: stockItems.name })
              .from(stockItems)
              .where(inArray(stockItems.id, offloadStockIds))
              .execute()
          : [];

      const stockMap = new Map([...poStockRows, ...offloadStockRows].map((s) => [s.id, s]));
      const lineItemsByPO = new Map<number, typeof allPoLineItems>();
      for (const li of allPoLineItems) {
        const poId = li.poId;
        const arr = lineItemsByPO.get(poId) || [];
        arr.push(li);
        lineItemsByPO.set(poId, arr);
      }

      const posWithItems = purchaseOrders.map((po) => {
        const lineItemsForPO = lineItemsByPO.get(po.id) || [];
        return {
          poNumber: po.poNumber,
          currency: po.currency,
          itemsTotal: includeCosts ? po.itemsTotal : null,
          freight: includeCosts ? po.freight : null,
          surcharge: includeCosts ? po.surcharge : null,
          fumigation: includeCosts ? po.fumigation : null,
          documentCharges: includeCosts ? po.documentCharges : null,
          discount: includeCosts ? po.discount : null,
          otherCharges: includeCosts ? po.otherCharges : null,
          status: po.status,
          lineItems: lineItemsForPO.map((item) => {
            const stockItem = item.stockItemId ? stockMap.get(item.stockItemId) : null;
            return {
              stockItemCode: stockItem?.code || "",
              stockItemName: stockItem?.name || item.itemName,
              quantity: item.quantity,
              rate: includeCosts ? item.rate : null,
              lineTotal: includeCosts ? item.lineTotal : null,
            };
          }),
        };
      });

      let offloadDetails = null;
      if (offloadRecord) {
        const location = await storage.getLocationById(offloadRecord.locationId);
        offloadDetails = {
          locationName: location?.name || "",
          duties: includeCosts ? offloadRecord.duties : null,
          officeCharges: includeCosts ? offloadRecord.officeCharges : null,
          transferCharges: includeCosts ? offloadRecord.transferCharges : null,
          transportFees: includeCosts ? offloadRecord.transportFees : null,
          totalCharges: includeCosts ? offloadRecord.totalCharges : null,
          totalBales: offloadRecord.totalBales,
          additionalCostPerBale: includeCosts ? offloadRecord.additionalCostPerBale : null,
          offloadedAt: offloadRecord.offloadedAt,
          offloadItems: offloadItems.map((item) => {
            const stockItem = item.stockItemId ? stockMap.get(item.stockItemId) : null;
            return {
              stockItemCode: stockItem?.code || "",
              stockItemName: stockItem?.name || "",
              quantity: item.quantity,
              rate: includeCosts ? item.rate : null,
              totalValue: includeCosts ? item.totalValue : null,
            };
          }),
        };
      }

      // Derive destination amounts only from its authorized local PO.
      const destinationItems = sumMoney(purchaseOrders.map((po) => po.itemsTotal));
      const destinationCharges = sumMoney(
        purchaseOrders.map((po) =>
          sumMoney([po.freight, po.surcharge, po.fumigation, po.documentCharges, po.otherCharges]).minus(
            toMoney(po.discount)
          )
        )
      );
      const exportData = {
        exportDate: new Date().toISOString(),
        container: {
          containerNumber: container.containerNumber,
          supplierName: supplier?.legalName || "",
          numberPlate: container.numberPlate || "",
          status: container.status,
          importDate: container.importDate,
          itemsTotal: !includeCosts ? null : destinationView ? destinationItems.toFixed(2) : container.itemsTotal,
          chargesTotal: !includeCosts ? null : destinationView ? destinationCharges.toFixed(2) : container.chargesTotal,
          grandTotal: !includeCosts
            ? null
            : destinationView
              ? destinationItems.plus(destinationCharges).toFixed(2)
              : container.grandTotal,
          itemName: destinationView ? null : container.itemName,
          ratePerKg: includeCosts && !destinationView ? container.ratePerKg : null,
          totalKg: destinationView ? null : container.totalKg,
        },
        supplier: {
          code: supplier?.code || "",
          legalName: supplier?.legalName || "",
        },
        purchaseOrders: posWithItems,
        offload: offloadDetails,
      };

      res.json(exportData);
    } catch (error: unknown) {
      logger.error("Container export error:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // Export all containers as Excel (one sheet per container)
  app.get("/api/containers/export-all", requireAuth, requireNonPOS, async (req, res) => {
    try {
      if (!req.session.currentCompanyId) {
        return res.status(400).json({ message: "No company selected" });
      }

      const includeCosts = await canExportErpCosts(req, "container_costs");
      const allContainers = await storage.getAllContainers(req.session.currentCompanyId);
      const workbook = createWorkbook();
      const details = await loadContainersExportDetails(allContainers, req.session.currentCompanyId);

      for (const container of allContainers) {
        const supplierName = details.supplierNames.get(container.supplierId);
        const purchaseOrders = details.purchaseOrdersByContainer.get(container.id) ?? [];

        const sheetData: unknown[][] = [];

        sheetData.push(["CONTAINER DETAILS"]);
        sheetData.push(["Container Number", container.containerNumber]);
        sheetData.push(["Supplier", supplierName || ""]);
        sheetData.push(["Status", container.status]);
        sheetData.push(["Import Date", container.importDate]);
        if (includeCosts) {
          sheetData.push(["Items Total", container.itemsTotal]);
          sheetData.push(["Charges Total", container.chargesTotal]);
          sheetData.push(["Grand Total", container.grandTotal]);
        }
        if (container.itemName) {
          sheetData.push(["Manual Item", container.itemName]);
          if (includeCosts) sheetData.push(["Rate/Kg", container.ratePerKg]);
          sheetData.push(["Total Kg", container.totalKg]);
        }
        sheetData.push([]);

        for (const po of purchaseOrders) {
          sheetData.push(["PURCHASE ORDER: " + po.poNumber]);
          if (includeCosts) {
            sheetData.push(["Currency", po.currency]);
            sheetData.push(["Items Total", po.itemsTotal]);
            sheetData.push(["Freight", po.freight]);
            sheetData.push(["Surcharge", po.surcharge]);
            sheetData.push(["Fumigation", po.fumigation]);
            sheetData.push(["Document Charges", po.documentCharges]);
            sheetData.push(["Discount", po.discount]);
            sheetData.push(["Other Charges", po.otherCharges]);
          }
          sheetData.push([]);

          const lineItems = details.lineItemsByPo.get(po.id) ?? [];
          if (lineItems.length > 0) {
            sheetData.push(["Stock Code", "Item Name", "Quantity", ...(includeCosts ? ["Rate", "Line Total"] : [])]);
            for (const item of lineItems) {
              const stockItem = item.stockItemId ? details.stockItems.get(item.stockItemId) : null;
              sheetData.push([
                stockItem?.code || "",
                stockItem?.name || item.itemName,
                item.quantity,
                ...(includeCosts ? [item.rate, item.lineTotal] : []),
              ]);
            }
            sheetData.push([]);
          }
        }

        const offloadRecord = details.offloadByContainer.get(container.id);
        if (offloadRecord) {
          const locationName = details.locationNames.get(offloadRecord.locationId);
          sheetData.push(["OFFLOAD DETAILS"]);
          sheetData.push(["Location", locationName || ""]);
          if (includeCosts) {
            sheetData.push(["Duties", offloadRecord.duties]);
            sheetData.push(["Office Charges", offloadRecord.officeCharges]);
            sheetData.push(["Transfer Charges", offloadRecord.transferCharges]);
            sheetData.push(["Transport Fees", offloadRecord.transportFees]);
            sheetData.push(["Total Charges", offloadRecord.totalCharges]);
          }
          sheetData.push(["Total Bales", offloadRecord.totalBales]);
          if (includeCosts) sheetData.push(["Additional Cost/Bale", offloadRecord.additionalCostPerBale]);
          sheetData.push(["Offloaded At", offloadRecord.offloadedAt?.toISOString() || ""]);
          sheetData.push([]);

          const offloadItems = details.offloadItemsByOffload.get(offloadRecord.id) ?? [];

          if (offloadItems.length > 0) {
            sheetData.push(["OFFLOAD ITEMS"]);
            sheetData.push(["Stock Code", "Item Name", "Quantity", ...(includeCosts ? ["Rate", "Total Value"] : [])]);
            for (const item of offloadItems) {
              const stockItem = details.stockItems.get(item.stockItemId);
              sheetData.push([
                stockItem?.code || "",
                stockItem?.name || "",
                item.quantity,
                ...(includeCosts ? [item.rate, item.totalValue] : []),
              ]);
            }
          }
        }

        const sheetName = container.containerNumber.replace(/[\\/*?:[\]]/g, "_").substring(0, 31);
        aoaToSheet(workbook, sheetData, sheetName);
      }

      // One sectioned worksheet per container: never insert global title rows.
      styleSpecializedWorkbook(workbook, {
        appearance: await loadCompanyExcelAppearance(req.session.currentCompanyId),
        sheets: workbook.worksheets.map((ws) => ({ name: ws.name, purpose: "report" as const })),
      });
      const buffer = await writeWorkbook(workbook);

      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="containers_export_${getClientDate(req)}.xlsx"`);
      res.send(buffer);
    } catch (error: unknown) {
      logger.error("Container export-all error:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // Phase 19 (A): POST /api/sales-import/backfill is removed. It wiped the lines
  // of every Sales voucher of the company not shaped as Dr cash / Cr SALES_REV
  // and reposted them from float sums with no audit (production 2026-10-10:
  // no line carries its "(Backfilled)" narration, so it never ran there).

  // Price import from Excel: preview matching by stock item code
}
