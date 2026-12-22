// Extracted from ./updateActiveJournal.ts
import { logger } from "../../lib/logger";
import { checkVoucherWhatsAppPrompt } from "./voucherWhatsappPrompt";

type JournalWhatsAppPrompt = {
  prompt: boolean;
  accountId?: number;
  voucherDate?: string;
  month?: string;
};

/** The WhatsApp prompt check is non-fatal: a failure is logged and no prompt is offered. */
export async function journalWhatsAppPrompt(p: {
  companyId: number;
  voucherId: number;
  voucherDate: string;
  entries: Parameters<typeof checkVoucherWhatsAppPrompt>[0]["entries"];
  mainAccountId: number | undefined;
  mainAccountType: string | undefined;
}): Promise<JournalWhatsAppPrompt> {
  const { companyId, voucherId, voucherDate, entries, mainAccountId, mainAccountType } = p;
  let whatsapp: JournalWhatsAppPrompt = { prompt: false };
  try {
    whatsapp = await checkVoucherWhatsAppPrompt({
      companyId,
      voucherType: "Journal",
      voucherDate,
      preferred: mainAccountId ? { accountId: mainAccountId, accountType: mainAccountType || "ledger" } : undefined,
      entries,
    });
  } catch (error: unknown) {
    logger.error("Central journal update WhatsApp check failed (non-fatal)", {
      companyId,
      voucherId,
      error,
    });
  }
  return whatsapp;
}
