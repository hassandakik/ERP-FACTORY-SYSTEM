import { db } from "../db";
import * as schema from "@shared/schema";
import { and, asc, desc, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import { callAIWithFallback, type AIProvider } from "./aiProviders";
import { RE_ACCOUNT_QUERY } from "./intent";
import { parseMoneyInput, plusMoney, toMoney } from "../lib/money";
import { buildVoucherStockAndPriceDrafts } from "./buildVoucherStockAndPriceDrafts";
/** Asks the model which account the message is about and what the user wants to know; null when it is not an account question. */
async function extractAccountQuery(
  userMessage: string,
  accounts: {
    id: number;
    name: string;
    code: string;
    accountType: string;
    openingBalance: string | null;
    openingBalanceSide: string | null;
  }[],
  selectedProvider: AIProvider
) {
  const acctPrompt = `You are an accounts query extraction assistant.
User message: "${userMessage}"
Ledger accounts (id:name:code:type): ${accounts.map((a) => `${a.id}:${a.name}:${a.code}:${a.accountType}`).join(" | ")}

Determine the query type and extract fields:
- queryType: "balance" | "transactions" | "balance_history"
  - "balance": user wants current balance of an account
  - "transactions": user wants to find payments/transactions by description or amount for an account
  - "balance_history": user wants to know when an account had a specific balance amount
- accountId: best matching account id (fuzzy match on name or code)
- accountName: matching account name
- searchTerm: description keyword to search (for transactions queryType, if any)
- searchAmount: specific amount to find (number, for transactions or balance_history queryType, if any)
- targetBalance: the balance amount they are asking about (for balance_history queryType)

RULES:
1. Fuzzy match account names — partial names and abbreviations work.
2. searchTerm, searchAmount, targetBalance are optional — only include if clearly in the message.
3. For "balance" queries: just accountId and accountName are needed.
4. For "transactions": accountId + at least one of searchTerm or searchAmount.
5. For "balance_history": accountId + targetBalance.

Respond with ONLY valid JSON (no markdown):
{"queryType":"balance"|"transactions"|"balance_history","accountId":NUMBER,"accountName":"...","searchTerm":"...","searchAmount":NUMBER_OR_NULL,"targetBalance":NUMBER_OR_NULL}

If intent is not about an account query, respond with exactly: null`;

  const acctResult = await callAIWithFallback(selectedProvider, acctPrompt, [], "Extract account query");
  const rawAcct = acctResult.response
    .trim()
    .replace(/```json\n?|```/g, "")
    .trim();

  return rawAcct !== "null" && rawAcct.startsWith("{") ? JSON.parse(rawAcct) : null;
}

export async function buildLookupDrafts(params: {
  userMessage: string;
  companyId: number;
  selectedProvider: AIProvider;
}) {
  const voucherStockAndPriceDrafts = await buildVoucherStockAndPriceDrafts(params);
  const { userMessage, companyId, selectedProvider, voucherSearchResults, stockItemDraft, priceUpdateDraft } =
    voucherStockAndPriceDrafts;

  // ── Account queries: balance / transaction search / balance history ──
  let accountQueryResult = undefined;

  if (RE_ACCOUNT_QUERY.test(userMessage)) {
    try {
      const accounts = await db
        .select({
          id: schema.ledgerAccounts.id,
          name: schema.ledgerAccounts.name,
          code: schema.ledgerAccounts.code,
          accountType: schema.ledgerAccounts.accountType,
          openingBalance: schema.ledgerAccounts.openingBalance,
          openingBalanceSide: schema.ledgerAccounts.openingBalanceSide,
        })
        .from(schema.ledgerAccounts)
        .where(
          and(
            eq(schema.ledgerAccounts.companyId, companyId),
            eq(schema.ledgerAccounts.active, true),
            isNull(schema.ledgerAccounts.deletedAt)
          )
        )
        .orderBy(schema.ledgerAccounts.name)
        .limit(150);

      const parsed = await extractAccountQuery(userMessage, accounts, selectedProvider);
      if (parsed && parsed.accountId && parsed.queryType) {
        const requireAccount = () => {
          const account = accounts.find((a) => a.id === parsed.accountId);
          if (!account) throw new Error("Account not found");
          return account;
        };
        const acct = requireAccount();
        const loadAccountDetails = async () => {
          if (parsed.queryType === "balance") {
            // Compute current balance from voucher entries
            const rows = await db
              .select({
                totalDebit: sql<string>`COALESCE(SUM(CAST(${schema.voucherEntries.debitAmount} AS numeric)), 0)`,
                totalCredit: sql<string>`COALESCE(SUM(CAST(${schema.voucherEntries.creditAmount} AS numeric)), 0)`,
              })
              .from(schema.voucherEntries)
              .innerJoin(
                schema.vouchers,
                and(
                  eq(schema.voucherEntries.voucherId, schema.vouchers.id),
                  eq(schema.vouchers.optional, false),
                  isNull(schema.vouchers.deletedAt)
                )
              )
              .where(eq(schema.voucherEntries.ledgerAccountId, parsed.accountId));

            const dr = toMoney(rows[0]?.totalDebit).toNumber();
            const cr = toMoney(rows[0]?.totalCredit).toNumber();
            const ob = toMoney(acct.openingBalance).toNumber();
            const obSide = acct.openingBalanceSide || "Dr";
            const balance = (obSide === "Cr" ? -ob : ob) + dr - cr;
            accountQueryResult = {
              queryType: "balance",
              accountId: parsed.accountId,
              accountName: acct.name,
              balance: toMoney(balance.toFixed(2)).toNumber(),
            };
            return { value: { voucherSearchResults, stockItemDraft, priceUpdateDraft, accountQueryResult } };
          }
          if (parsed.queryType === "transactions") {
            // Search transactions by description and/or amount
            const conditions: (SQL | undefined)[] = [
              eq(schema.voucherEntries.ledgerAccountId, parsed.accountId),
              eq(schema.vouchers.optional, false),
              isNull(schema.vouchers.deletedAt),
            ];
            if (parsed.searchTerm) {
              conditions.push(
                or(
                  ilike(schema.vouchers.description, `%${parsed.searchTerm}%`),
                  ilike(schema.voucherEntries.narration, `%${parsed.searchTerm}%`),
                  ilike(schema.vouchers.voucherNumber, `%${parsed.searchTerm}%`)
                )
              );
            }
            if (parsed.searchAmount) {
              const amt = String(toMoney(parsed.searchAmount).toFixed(2));
              conditions.push(
                or(
                  sql`CAST(${schema.voucherEntries.debitAmount} AS numeric) = ${toMoney(amt).toNumber()}`,
                  sql`CAST(${schema.voucherEntries.creditAmount} AS numeric) = ${toMoney(amt).toNumber()}`,
                  sql`CAST(${schema.vouchers.totalAmount} AS numeric) = ${toMoney(amt).toNumber()}`
                )
              );
            }
            const txRows = await voucherIdentity()
              .innerJoin(schema.vouchers, and(eq(schema.voucherEntries.voucherId, schema.vouchers.id)))
              .where(and(...conditions))
              .orderBy(desc(schema.vouchers.voucherDate))
              .limit(10);

            accountQueryResult = {
              queryType: "transactions",
              accountId: parsed.accountId,
              accountName: acct.name,
              searchTerm: parsed.searchTerm,
              searchAmount: parsed.searchAmount,
              transactions: txRows,
            };
            return { value: { voucherSearchResults, stockItemDraft, priceUpdateDraft, accountQueryResult } };
          }
          return null;
        };
        const loadAccountDetailsResult = await loadAccountDetails();
        if (loadAccountDetailsResult) return loadAccountDetailsResult.value;
        const describeBalanceHistory = async () => {
          if (parsed.queryType === "balance_history") {
            // Get all transactions sorted by date, compute running balance, find when it crossed target
            const allRows = await db
              .select({
                voucherId: schema.voucherEntries.voucherId,
                voucherNumber: schema.vouchers.voucherNumber,
                voucherType: schema.vouchers.voucherType,
                voucherDate: schema.vouchers.voucherDate,
                description: schema.vouchers.description,
                debitAmount: schema.voucherEntries.debitAmount,
                creditAmount: schema.voucherEntries.creditAmount,
              })
              .from(schema.voucherEntries)
              .innerJoin(
                schema.vouchers,
                and(
                  eq(schema.voucherEntries.voucherId, schema.vouchers.id),
                  eq(schema.vouchers.optional, false),
                  isNull(schema.vouchers.deletedAt)
                )
              )
              .where(eq(schema.voucherEntries.ledgerAccountId, parsed.accountId))
              .orderBy(asc(schema.vouchers.voucherDate));

            const findMatchingTargets = () => {
              const ob = toMoney(acct.openingBalance).toNumber();
              const obSide = acct.openingBalanceSide || "Dr";
              let running = obSide === "Cr" ? -ob : ob;
              // A missing or invalid extracted target stays NaN, so it matches nothing
              // instead of searching for a zero balance.
              const target = parseMoneyInput(parsed.targetBalance)?.toNumber() ?? NaN;
              const tolerance = Math.max(Math.abs(target) * 0.01, 1); // 1% or ±1

              const matches = [];
              for (const row of allRows) {
                running = plusMoney(running, toMoney(row.debitAmount).minus(toMoney(row.creditAmount)));
                if (Math.abs(running - target) <= tolerance) {
                  matches.push({ ...row, balanceAfter: toMoney(running.toFixed(2)).toNumber() });
                  if (matches.length >= 5) break;
                }
              }
              return { target, matches };
            };
            const { target, matches } = findMatchingTargets();
            accountQueryResult = {
              queryType: "balance_history",
              accountId: parsed.accountId,
              accountName: acct.name,
              targetBalance: target,
              matches,
            };
          }
        };
        await describeBalanceHistory();
      }
    } catch (_) {
      // Account query failed silently
    }
  }

  return { voucherSearchResults, stockItemDraft, priceUpdateDraft, accountQueryResult };
}

function voucherIdentity() {
  return db
    .select({
      voucherId: schema.voucherEntries.voucherId,
      voucherNumber: schema.vouchers.voucherNumber,
      voucherType: schema.vouchers.voucherType,
      voucherDate: schema.vouchers.voucherDate,
      description: schema.vouchers.description,
      narration: schema.voucherEntries.narration,
      debitAmount: schema.voucherEntries.debitAmount,
      creditAmount: schema.voucherEntries.creditAmount,
      totalAmount: schema.vouchers.totalAmount,
    })
    .from(schema.voucherEntries);
}
