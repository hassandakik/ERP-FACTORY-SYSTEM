// Extracted from ./creditSalesImportRoutes.ts to keep that module under the source-size cap.
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { PosZmwRateError } from "../../services/pos/posZmwRatePolicy";
import { logger } from "../../lib/logger";
import { and, eq } from "drizzle-orm";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { creditSalesImportInput } from "./salesImportRouteSchemas";
import { adjustInventory } from "../../inventoryHelper";
import { postStockMovementTx } from "../../services/inventory/stockMovementIntegrityService";
import { getClientDate } from "../../lib/dateUtils";
import { MoneyDecimal, moneyString, sumMoney, toMoney } from "../../lib/money";
import { postErpVoucherTx, sessionPostingActor } from "../../services/accounting/erp-voucher-posting/erpVoucherPosting";
import { InvalidExchangeRateError } from "../../services/accounting/currencyAmounts";
import { inventory, salesItems, stockItemLocationPrices } from "@shared/schema";
import {
  financialOperationFingerprint,
  withDurableFinancialOperation,
} from "../../services/accounting/durableFinancialOperation";
import {
  financialOperationRequestPayload,
  resolveFinancialOperationKey,
} from "../../services/accounting/financialOperationRequest";
import { postSaleCogsTx, relievedValue } from "../../services/accounting/perpetualInventory/saleCogs";
import {
  assertNoBaleMirrorMovementTx,
  sendBaleMirrorMovementRefusal,
} from "../../services/accounting/perpetualInventory/cutoverRefusal";
import { canonicalStockMovementAdapter } from "./registerCreditSalesImportPreviewRoutes";
import {
  prepareCreditSalesImportCommit,
  insertCreditSaleCustomerBalanceTx,
  sendCreditImportBackgroundReports,
} from "./creditSalesImportCommitSteps";
import { voidAsync } from "@shared/voidAsync";

export function registerCreditSalesImportCommitRoutes(app: Express) {
  // Credit Sales Import - Import credit sales transactions
  app.post(
    "/api/credit-sales-import/import",
    requireAuth,
    validateRequest(creditSalesImportInput),
    async (req, res) => {
      try {
        const preparedImport = await prepareCreditSalesImportCommit(req, res);
        if (preparedImport.done) return preparedImport.value;
        const {
          locationId,
          saleDate,
          items,
          customerId,
          lockedPosCurrency,
          nativeTransaction,
          location,
          lineAmounts,
          customer,
          salesRevenueAccount,
          customerLedgerAccountId,
        } = preparedImport;

        let createdVoucher = null;

        const operationKey = resolveFinancialOperationKey(req);
        const operation = await withDurableFinancialOperation(
          {
            companyId: req.session.currentCompanyId!,
            operationName: "credit-sales-import.create",
            idempotencyKey: operationKey,
            requestFingerprint: financialOperationFingerprint({
              method: req.method,
              path: req.path,
              companyId: req.session.currentCompanyId!,
              body: financialOperationRequestPayload(req.body),
            }),
          },
          async (tx) => {
            // Phase 22 (B): the credit sale posts through the central engine first
            // (number allocated there; identity = the durable operation key). Its
            // lines are the sale value, each line at cents as the sale items store it.
            const totalSales = sumMoney(
              lineAmounts.map((amounts) => moneyString(amounts!.quantity.times(amounts!.rate)))
            ).toFixed(2);
            let relieved = new MoneyDecimal(0);
            const { voucher } = await postErpVoucherTx(tx, {
              companyId: req.session.currentCompanyId!,
              locationId,
              voucherType: "Sales",
              voucherDate: saleDate,
              description: `Credit Sale Import - ${items.length} items - Customer: ${customer.legalName}`,
              currency: lockedPosCurrency.currency,
              exchangeRate: lockedPosCurrency.exchangeRate,
              lines: [
                {
                  ledgerAccountId: customerLedgerAccountId!,
                  debit: totalSales,
                  transaction: nativeTransaction(totalSales),
                  narration: `Credit Sale to ${customer.legalName} - ${items.length} items`,
                },
                {
                  ledgerAccountId: salesRevenueAccount.id,
                  credit: totalSales,
                  transaction: nativeTransaction(totalSales),
                  narration: `Credit Sale Revenue - ${items.length} items`,
                },
              ],
              source: { type: "credit-sales-import", id: `${req.session.currentCompanyId}:${operationKey}` },
              actor: sessionPostingActor(req, "Credit sales import"),
              metadata: { locationName: location.name, isCreditSale: true },
            });
            const voucherNumber = voucher.voucherNumber;

            for (const [index, item] of items.entries()) {
              const { quantity, rate } = lineAmounts[index]!;
              const stockItem = await storage.getStockItemByCodeOrAlias(item.barcode, req.session.currentCompanyId!);
              if (!stockItem) {
                throw new Error(`Stock item not found for barcode: ${item.barcode}`);
              }
              // Wave 11: a factory bale-mirror item is sold in the factory after the cut-over.
              await assertNoBaleMirrorMovementTx(
                tx,
                req.session.currentCompanyId!,
                [stockItem.id],
                "credit-sales-import"
              );

              const [inventoryRecord] = await tx
                .select()
                .from(inventory)
                .where(and(eq(inventory.stockItemId, stockItem.id), eq(inventory.locationId, locationId)))
                .limit(1);

              const costPrice = inventoryRecord ? toMoney(inventoryRecord.averageRate) : new MoneyDecimal(0);

              // Each line is stored at cents; the voucher total is the sum of the stored lines.
              const itemSales = moneyString(quantity.times(rate));
              const itemCost = moneyString(quantity.times(costPrice));
              const profit = toMoney(itemSales).minus(itemCost).toFixed(2);

              // Look up configured price for this item/location
              const [importCreditLocPrice] = await tx
                .select()
                .from(stockItemLocationPrices)
                .where(
                  and(
                    eq(stockItemLocationPrices.stockItemId, stockItem.id),
                    eq(stockItemLocationPrices.locationId, locationId)
                  )
                )
                .limit(1);
              const importCreditConfiguredPrice = toMoney(
                importCreditLocPrice?.sellingPrice || stockItem.sellingPrice || "0"
              );

              const issued = await adjustInventory(
                tx,
                locationId,
                stockItem.id,
                -quantity.toNumber(),
                req.session.currentCompanyId!
              );
              const [saleItem] = await tx
                .insert(salesItems)
                .values({
                  voucherId: voucher.id,
                  stockItemId: stockItem.id,
                  quantity: quantity.toString(),
                  sellingPrice: rate.toString(),
                  costPrice: costPrice.toString(),
                  totalSales: itemSales,
                  totalCost: itemCost,
                  profit,
                  configuredPrice: importCreditConfiguredPrice.gt(0) ? importCreditConfiguredPrice.toFixed(6) : null,
                  // Wave 11: the exact value the issue relieved, what a reversal restores.
                  valueMoved: relievedValue(issued).toFixed(2),
                })
                .returning({ id: salesItems.id });

              relieved = relieved.plus(relievedValue(issued));
              await postStockMovementTx(
                tx,
                {
                  companyId: req.session.currentCompanyId!,
                  stockItemId: stockItem.id,
                  kind: "issue",
                  quantity: quantity.abs().toString(),
                  unitCost: MoneyDecimal.max(costPrice, 0).toString(),
                  fromLocationId: locationId,
                  occurredAt: new Date(`${saleDate}T00:00:00.000Z`).toISOString(),
                  source: {
                    sourceType: "credit-sales-import",
                    sourceId: String(voucher.id),
                    idempotencyKey: `credit-sales-import:${voucher.id}:${saleItem.id}`,
                  },
                  actor: {
                    userId: req.session.userId,
                    username: req.session.username,
                    reason: `Credit sales import ${voucher.voucherNumber}`,
                  },
                  allowNegativeStock: true,
                },
                canonicalStockMovementAdapter
              );
            }

            createdVoucher = voucher;
            // Perpetual inventory (wave 8.1): the exact value the import took out of stock.
            await postSaleCogsTx(tx, {
              companyId: req.session.currentCompanyId!,
              saleVoucherId: voucher.id,
              saleVoucherNumber: voucherNumber,
              voucherDate: saleDate,
              locationId,
              relieved,
            });

            await insertCreditSaleCustomerBalanceTx(tx, req, {
              customerId,
              saleDate,
              voucher,
              totalSales,
              items,
            });
            return {
              value: { voucher, totalSales },
              resultReference: voucher.id,
            };
          }
        );
        createdVoucher = operation.value.voucher;

        res.json({
          success: true,
          voucher: createdVoucher,
          itemsCount: items.length,
          totalSales: toMoney(operation.value.totalSales).toFixed(2),
          customerName: customer.legalName,
        });

        // Background: send invoice + stock report after response is already sent
        if (createdVoucher && location.whatsappGroupChatId) {
          const _companyId = req.session.currentCompanyId!;
          const _chatId = location.whatsappGroupChatId;
          const _locName = location.name;
          const _locId = locationId;
          const _saleDate = saleDate;
          const _voucherDate = createdVoucher.voucherDate;
          const _voucherId = createdVoucher.id;
          const _custName = customer.legalName ?? "";
          const _senderName = req.user?.username || "Import";
          const _dateStr = getClientDate(req);
          setImmediate(
            voidAsync(async () => {
              await sendCreditImportBackgroundReports(req, {
                _companyId,
                _chatId,
                _locName,
                _locId,
                _saleDate,
                _voucherDate,
                _voucherId,
                _custName,
                _senderName,
                _dateStr,
              });
            })
          );
        }
      } catch (error: unknown) {
        if (sendBaleMirrorMovementRefusal(res, error)) return;
        if (error instanceof PosZmwRateError) {
          return res.status(error.statusCode).json({ code: error.code, message: error.message });
        }
        if (error instanceof InvalidExchangeRateError) {
          return res.status(400).json({ code: "IMPORT_EXCHANGE_RATE_INVALID", message: error.message });
        }
        logger.error("Credit Sales Import error:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
