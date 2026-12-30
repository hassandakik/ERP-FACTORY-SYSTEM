import { confirmAction } from "@/components/ConfirmHost";
import { stockTransferChargesCatalog, stockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";
import { getInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import {
  assertCompanyMutationSnapshot,
  assertPreparedCompanyMutationStillCurrent,
  type captureCompanyMutationSnapshot,
} from "./companyCacheScope";

interface ShortageConflict {
  code?: string;
  confirmation?: string;
  shortages?: { source: number; item: number; available: string; required: string; closing: string }[];
}

/** Repeats a transfer refused for negative source stock once the user accepts it; any other answer is returned as is. */
export async function resendReviewedShortage(
  response: Response,
  request: { url: string; init: RequestInit },
  actionScope: ReturnType<typeof captureCompanyMutationSnapshot>
): Promise<Response> {
  if (response.status !== 409) return response;
  const headers = await confirmTransferShortage(response, request.init.headers, actionScope);
  return headers ? fetch(request.url, { ...request.init, headers }) : response;
}

/**
 * Asks the user to accept negative source stock when the server refused a
 * transfer for it. Returns the headers that repeat the request with the
 * confirmation, or null when the refusal was about something else.
 */
async function confirmTransferShortage(
  response: Response,
  sentHeaders: HeadersInit | undefined,
  actionScope: ReturnType<typeof captureCompanyMutationSnapshot>
): Promise<Headers | null> {
  const conflict: ShortageConflict | null = await response
    .clone()
    .json()
    .catch(() => null);
  if (conflict?.code !== "TRANSFER_CONFIRM_SHORTAGE" || !conflict.confirmation || !conflict.shortages?.length)
    return null;
  // The first message of the session may still be loading its language; English is the fallback.
  await stockTransferChargesCatalog.load(getInterfaceLanguage()).catch(() => undefined);
  assertCompanyMutationSnapshot(actionScope);
  const accepted = await confirmAction({
    title: stockTransferChargeText("confirmNegativeSourceTitle"),
    description: stockTransferChargeText("confirmNegativeSourceDescription"),
    confirmText: stockTransferChargeText("confirmNegativeSourcePost"),
    details: conflict.shortages.map((line) => ({
      label: stockTransferChargeText("confirmNegativeSourceLine", { location: line.source, item: line.item }),
      value: `${line.available} − ${line.required} = ${line.closing}`,
    })),
  });
  if (!accepted) throw new Error(stockTransferChargeText("transferPostingCancelled"));
  // The company or session can change while the question is open.
  assertCompanyMutationSnapshot(actionScope);
  assertPreparedCompanyMutationStillCurrent(sentHeaders);
  const headers = new Headers(sentHeaders);
  headers.set("X-Transfer-Confirmation", conflict.confirmation);
  return headers;
}
