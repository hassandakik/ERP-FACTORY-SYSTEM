// Extracted from ./registerCreditSalesImportCommitRoutes.ts
import type { Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { assertZmwImportPrices, resolveLockedZmwPosCurrency } from "../../services/pos/posZmwRatePolicy";
import { logger } from "../../lib/logger";
import { and, desc, eq } from "drizzle-orm";
import { db, type DbTransaction } from "../../db";
import { storage } from "../../storage";
import { toMoney } from "../../lib/money";
import type { postErpVoucherTx } from "../../services/accounting/erp-voucher-posting/erpVoucherPosting";
import { validateHistoricalRate } from "../../services/accounting/currencyAmounts";
import { generateInvoicePdf } from "../../helpers/generateInvoicePdf";
import { generateStockPdf } from "../../helpers/generateStockPdf";
import { getErpExportVisibility } from "../../helpers/exportVisibility";
import { sendWhatsAppFileByUploadPos, sendWhatsAppFileToChatIdPos } from "../../services/whatsappService";
import { companies, customerBalances, ledgerAccounts } from "@shared/schema";
import { importLineAmounts } from "./registerCreditSalesImportPreviewRoutes";
import { getSessionCompanyId } from "../../lib/requestContext";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

/** Request validation, rate lock and ledger-account resolution before the durable operation. */
/** Each line's amounts, or null when any line's quantity or rate is invalid. */
function parseImportLineAmounts(items: Array<{ quantity: unknown; rate: unknown }>) {
  const lineAmounts: NonNullable<ReturnType<typeof importLineAmounts>>[] = [];
  for (const item of items) {
    const amounts = importLineAmounts(item.quantity, item.rate);
    if (!amounts) return null;
    lineAmounts.push(amounts);
  }
  return lineAmounts;
}

export async function prepareCreditSalesImportCommit(req: Request, res: Response) {
  if (!req.session.currentCompanyId) {
    return { done: true as const, value: sendNoCompanySelected(res) };
  }

  const { locationId, saleDate, items, customerId, currency, exchangeRate } = req.body;
  const hasMissingRequiredFields = () => !locationId || !saleDate || !items || !Array.isArray(items) || !customerId;
  if (hasMissingRequiredFields()) {
    return { done: true as const, value: res.status(400).json({ message: "Missing required fields" }) };
  }

  // Verify the company's effective-dated rate and every USD/native sheet
  // price BEFORE any customer, voucher, inventory, or financial-operation
  // write. This applies to imported credit sales as well as cash sales.
  const lockedPosCurrency = await resolveLockedZmwPosCurrency(
    req.session.currentCompanyId,
    saleDate,
    currency,
    exchangeRate
  );
  assertZmwImportPrices(items, lockedPosCurrency);
  // The central voucher poster requires ORIGINAL-currency debit/credit fields
  // for every non-USD sale. CFA was previously omitted here (only ZMW was
  // included), so every Mali credit import failed before writing a voucher.
  const nativeRate =
    lockedPosCurrency.currency === "USD"
      ? null
      : validateHistoricalRate(
          lockedPosCurrency.exchangeRate,
          `${lockedPosCurrency.currency} credit sales import exchange rate`
        );
  const nativeTransaction = (total: string) =>
    nativeRate
      ? {
          currency: lockedPosCurrency.currency,
          amount: toMoney(total)
            .times(nativeRate)
            .toFixed(lockedPosCurrency.currency === "ZMW" ? 6 : 2),
          rate: nativeRate.toFixed(),
        }
      : null;

  const location = await storage.getLocationById(locationId);
  if (!location || location.companyId !== req.session.currentCompanyId) {
    return { done: true as const, value: res.status(400).json({ message: "Location not found" }) };
  }
  const lineAmounts = parseImportLineAmounts(items);
  if (!lineAmounts) return { done: true as const, value: res.status(400).json({ message: "Invalid amount" }) };

  let customer = await storage.getCustomerById(customerId);
  if (!customer || customer.companyId !== req.session.currentCompanyId) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid customer" }) };
  }
  if (customer.ledgerAccountId) {
    const [linkedLedger] = await db
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(
        and(eq(ledgerAccounts.id, customer.ledgerAccountId), eq(ledgerAccounts.companyId, req.session.currentCompanyId))
      )
      .limit(1);
    if (!linkedLedger) {
      return {
        done: true as const,
        value: res.status(400).json({ message: "Customer ledger account must belong to the customer company" }),
      };
    }
  }

  const companyId = getSessionCompanyId(req);
  // Get or create "Sales Revenue" ledger account (safe: handles soft-deleted rows)
  const salesRevenueAccount = await storage.getOrCreateLedgerAccount({
    companyId,
    code: "SALES_REV",
    name: "Sales Revenue",
    accountType: "Income",
    subType: "Direct Income",
    openingBalance: "0",
    openingBalanceSide: "Cr",
    active: true,
  });

  // Get or create the customer's linked ledger account for receivables
  let customerLedgerAccountId = customer.ledgerAccountId;
  if (!customerLedgerAccountId) {
    const customerLedgerCode = `CUST_${customer.code}`;
    // Safe: reactivates a soft-deleted row instead of crashing on unique constraint
    const customerLedgerAccount = await storage.getOrCreateLedgerAccount({
      companyId,
      code: customerLedgerCode,
      name: `${customer.legalName} - Receivable`,
      accountType: "Asset",
      subType: "Sundry Debtors",
      openingBalance: "0",
      openingBalanceSide: "Dr",
      active: true,
    });
    const updatedCustomer = await storage.updateCustomer(customer.id, {
      ledgerAccountId: customerLedgerAccount.id,
    });
    if (updatedCustomer) customer = updatedCustomer;
    customerLedgerAccountId = customerLedgerAccount.id;
  }

  return {
    done: false as const,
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
  };
}

type CreditSaleVoucher = Awaited<ReturnType<typeof postErpVoucherTx>>["voucher"];

/** Appends the customer's running-balance row for the credit sale (inside the operation's transaction). */
export async function insertCreditSaleCustomerBalanceTx(
  tx: DbTransaction,
  req: Request,
  input: {
    customerId: number;
    saleDate: string;
    voucher: CreditSaleVoucher;
    totalSales: string;
    items: readonly unknown[];
  }
) {
  const { customerId, saleDate, voucher, totalSales, items } = input;
  // Add customer balance transaction (credit sale = debit to customer = they owe us)
  const companyId = getSessionCompanyId(req);
  // Get current running balance for this customer
  const [lastBalance] = await tx
    .select()
    .from(customerBalances)
    .where(and(eq(customerBalances.customerId, customerId), eq(customerBalances.companyId, companyId)))
    .orderBy(desc(customerBalances.id))
    .limit(1);

  const newBalance = toMoney(lastBalance?.balance).plus(totalSales);

  await tx.insert(customerBalances).values({
    customerId,
    companyId,
    transactionDate: saleDate,
    transactionType: "Credit Sale",
    referenceId: voucher.id,
    referenceType: "voucher",
    debitAmount: totalSales,
    creditAmount: "0",
    balance: newBalance.toString(),
    currency: "USD",
    description: `Credit Sale Import - ${items.length} items`,
  });
}

/** Values captured synchronously, before the background send is scheduled. */
export type CreditImportBackgroundContext = {
  _companyId: number;
  _chatId: string;
  _locName: string;
  _locId: number;
  _saleDate: string;
  _voucherDate: string | null;
  _voucherId: number;
  _custName: string;
  _senderName: string;
  _dateStr: string;
};

/** Background: send invoice + stock report after the response is already sent. */
export async function sendCreditImportBackgroundReports(req: Request, context: CreditImportBackgroundContext) {
  const {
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
  } = context;
  // 1. Invoice PDF
  try {
    const waVis = await getErpExportVisibility(req);
    // P/L cols auto-hide in the PDF generator when no configured price exists — don't gate on hideSalesProfitCost
    const hideProfitCols = waVis.hideSelling || waVis.hideCost;
    const pdfBuffer = await generateInvoicePdf(_voucherId, _companyId, _senderName, { hideProfitCols });
    const safeDate = (_voucherDate ?? _saleDate).replace(/[^0-9-]/g, "");
    const fileName =
      `${_custName} Invoice ${_locName} ${safeDate}`
        .replace(/[^\w\s.()-]/g, "_")
        .replace(/\s+/g, " ")
        .trim() + ".pdf";
    const invResult = await sendWhatsAppFileByUploadPos(_chatId, pdfBuffer, fileName, "");
    if (!invResult.success) logger.error(`[CreditImport-bg] Invoice send failed: ${invResult.error}`);
    else logger.info(`[CreditImport-bg] Invoice sent: ${fileName} → ${_chatId}`);
  } catch (e: unknown) {
    logger.error("[CreditImport-bg] Invoice send error:", { error: getErrorMessage(e) });
  }

  // 2. Stock report PDF
  try {
    const [co] = await db.select({ name: companies.name }).from(companies).where(eq(companies.id, _companyId)).limit(1);
    const companyName = co?.name || "Company";
    const { buffer: stockBuf, pageCount, rowCount } = await generateStockPdf(_companyId, companyName, _locId, _locName);
    const maxAllowedPages = Math.ceil(rowCount / 20) + 5;
    if (pageCount > maxAllowedPages) {
      logger.error(`[CreditImport-bg] Stock PDF safety guard: ${pageCount} pages for ${rowCount} rows — not sent`);
    } else {
      const stampStr = new Date().toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
      const stockName = `${_locName} STK ${companyName} ${_dateStr}`.replace(/[^\w\s.()-]/g, "_").trim();
      const stockRes = await sendWhatsAppFileToChatIdPos(
        _chatId,
        stockBuf,
        `${stockName}.pdf`,
        `Stock Report — ${_locName}\n${stampStr}`
      );
      if (!stockRes.success) logger.error(`[CreditImport-bg] Stock send failed: ${stockRes.error}`);
      else logger.info(`[CreditImport-bg] Stock report sent: ${stockName}.pdf → ${_chatId}`);
    }
  } catch (e: unknown) {
    logger.error("[CreditImport-bg] Stock send error:", { error: getErrorMessage(e) });
  }
}
