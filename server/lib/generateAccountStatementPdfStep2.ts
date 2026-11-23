// Extracted from ./accountStatementPdfGenerator.ts
import { storage } from "../storage";
import type { generateAccountStatementPdfStep1 } from "./generateAccountStatementPdfStep1";

export async function generateAccountStatementPdfStep2({
  companyId,
}: Pick<Awaited<ReturnType<typeof generateAccountStatementPdfStep1>>, "companyId">) {
  // ── 5. Company info ──
  const company = await storage.getCompanyById(companyId);
  const settings = await storage.getCompanySettings(companyId);
  const companyName = company?.name ?? "Company";
  const logoUrl: string | null = settings?.logoUrl ?? null;
  const baseCurrency = company?.baseCurrency ?? "USD";
  const currencySymbolMap: Record<string, string> = {
    USD: "$ ",
    GBP: "£",
    EUR: "€",
    CFA: "CFA ",
    XOF: "CFA ",
    XAF: "CFA ",
    CAD: "CA$ ",
    AUD: "A$ ",
    CHF: "CHF ",
    JPY: "¥",
    INR: "₹",
    AED: "AED ",
  };
  const currSym = currencySymbolMap[baseCurrency.toUpperCase()] ?? baseCurrency + " ";
  const fmtAmt = (n: number) => {
    const abs = Math.abs(n);
    const formatted = abs % 1 === 0 ? abs.toLocaleString("en") : abs.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return currSym + formatted;
  };
  return { companyName, logoUrl, fmtAmt };
}
