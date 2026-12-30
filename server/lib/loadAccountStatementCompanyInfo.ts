// Extracted from ./accountStatementPdfGenerator.ts
import { currencyAmountPrefix } from "@shared/currencyCatalog";
import { storage } from "../storage";
import type { buildAccountStatementRows } from "./buildAccountStatementRows";

export async function loadAccountStatementCompanyInfo({
  companyId,
}: Pick<Awaited<ReturnType<typeof buildAccountStatementRows>>, "companyId">) {
  // ── 5. Company info ──
  const company = await storage.getCompanyById(companyId);
  const settings = await storage.getCompanySettings(companyId);
  const logoUrl: string | null = settings?.logoUrl ?? null;
  const baseCurrency = company?.baseCurrency ?? "USD";
  const currSym = currencyAmountPrefix(baseCurrency);
  const fmtAmt = (n: number) => {
    const abs = Math.abs(n);
    const formatted = abs % 1 === 0 ? abs.toLocaleString("en") : abs.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return currSym + formatted;
  };
  return { logoUrl, fmtAmt };
}
