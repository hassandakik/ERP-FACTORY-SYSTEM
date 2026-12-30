/** Asks before a stock transfer is posted that would leave a source location below zero. */
import { confirmAction } from "@/components/ConfirmHost";
import { getInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import { stockTransferChargesCatalog, stockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";

interface SourceShortage {
  confirmation: string;
  shortages: { source: number; item: number; available: string; required: string; closing: string }[];
}

/** The shortage a 409 reply describes; null for every other reply. The reply stays readable. */
export async function readSourceShortage(res: Response): Promise<SourceShortage | null> {
  if (res.status !== 409) return null;
  const conflict = await res
    .clone()
    .json()
    .catch(() => null);
  const asked = conflict?.code === "TRANSFER_CONFIRM_SHORTAGE" && conflict.confirmation && conflict.shortages?.length;
  return asked ? conflict : null;
}

/** Throws when the user does not accept the negative stock. */
export async function confirmSourceShortage({ shortages }: SourceShortage): Promise<void> {
  // Asked from any screen, so the language file may not be loaded yet.
  await stockTransferChargesCatalog.load(getInterfaceLanguage()).catch(() => undefined);
  const accepted = await confirmAction({
    title: stockTransferChargeText("confirmShortageTitle"),
    description: stockTransferChargeText("confirmShortageDescription"),
    confirmText: stockTransferChargeText("confirmShortagePost"),
    tone: "destructive",
    details: shortages.map((line) => ({
      label: stockTransferChargeText("shortageLine", { location: line.source, item: line.item }),
      value: `${line.available} − ${line.required} = ${line.closing}`,
    })),
  });
  if (!accepted) throw new Error(stockTransferChargeText("shortageCancelled"));
}

export function withShortageConfirmed(init: RequestInit, { confirmation }: SourceShortage): RequestInit {
  const headers = new Headers(init.headers);
  headers.set("X-Transfer-Confirmation", confirmation);
  return { ...init, headers };
}
