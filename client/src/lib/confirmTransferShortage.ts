import { confirmAction } from "@/components/ConfirmHost";
import { shellText } from "@/i18n/catalog/shell";

interface TransferShortageReply {
  code?: string;
  confirmation?: string;
  shortages?: Array<Record<"source" | "item" | "available" | "required" | "closing", string | number>>;
}

/**
 * Asks before a transfer leaves its source below zero. The server refuses such a transfer first and lists the
 * shortages; its confirmation code is returned to send again. Null when the reply is about anything else.
 */
export async function confirmTransferShortage(response: Response): Promise<string | null> {
  if (response.status !== 409) return null;
  const reply = (await response
    .clone()
    .json()
    .catch(() => null)) as TransferShortageReply | null;
  if (reply?.code !== "TRANSFER_CONFIRM_SHORTAGE" || !reply.confirmation || !reply.shortages?.length) return null;
  const confirmed = await confirmAction({
    title: shellText("shell.transferShortageTitle"),
    description: shellText("shell.transferShortageDescription"),
    details: reply.shortages.map((line) => ({
      label: shellText("shell.transferShortageLine", { location: String(line.source), item: String(line.item) }),
      value: `${line.available} − ${line.required} = ${line.closing}`,
    })),
  });
  if (!confirmed) throw new Error(shellText("shell.transferShortageCancelled"));
  return reply.confirmation;
}
