import { normalizeWhatsAppStatementAccountType } from "@shared/whatsappStatementAccountType";
import { checkAccountWhatsAppRule } from "../../services/factoryWhatsappData";

type Candidate = { accountId?: unknown; accountType?: unknown; type?: unknown };

// Keep the existing single confirmation dialog. Prefer the selected account,
// then the legacy first ledger debit, then other posted voucher accounts.
export async function checkVoucherWhatsAppPrompt(opts: {
  companyId: number;
  voucherType: "Payment" | "Receipt" | "Journal";
  voucherDate: string;
  preferred?: Candidate;
  entries: unknown;
}): ReturnType<typeof checkAccountWhatsAppRule> {
  const entries = Array.isArray(opts.entries)
    ? opts.entries.filter((entry): entry is Candidate => !!entry && typeof entry === "object")
    : [];
  const firstLedgerDebit =
    opts.voucherType === "Journal"
      ? entries.find((entry) => entry.accountType === "ledger" && entry.type === "DR")
      : undefined;
  const candidates = [opts.preferred, firstLedgerDebit, ...entries];
  const seen = new Set<string>();
  for (const entry of candidates) {
    if (!entry) continue;
    const accountId = Number(entry.accountId);
    if (!Number.isSafeInteger(accountId) || accountId <= 0 || entry.accountType === undefined) continue;
    const accountType = normalizeWhatsAppStatementAccountType(entry.accountType);
    if (!accountType) continue;
    const key = `${accountType}:${accountId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const result = await checkAccountWhatsAppRule({
      companyId: opts.companyId,
      voucherType: opts.voucherType,
      voucherDate: opts.voucherDate,
      accountId,
      accountType,
    });
    if (result?.prompt) return result;
  }
  return { prompt: false };
}
