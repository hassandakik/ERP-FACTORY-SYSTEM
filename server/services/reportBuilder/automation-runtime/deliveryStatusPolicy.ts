export interface ReceiptIdentity {
  messageId: string;
  chatId: string;
  filename: string;
}

function matchesOutgoingDocument(message: Record<string, unknown>, expected: ReceiptIdentity): boolean {
  return (
    message.type === "outgoing" &&
    message.typeMessage === "documentMessage" &&
    message.sendByApi === true &&
    message.idMessage === expected.messageId &&
    message.chatId === expected.chatId &&
    message.fileName === expected.filename
  );
}

/** Reconcile a stored outgoing document receipt, never infer delivery from an
 * HTTP 200, an accepted upload, a different message, or an ambiguous result.
 */
export function receiptProvesDelivery(value: unknown, expected: ReceiptIdentity): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const message = value as Record<string, unknown>;
  if (!matchesOutgoingDocument(message, expected)) return false;
  if (message.isDeleted === true || message.isEdited === true) return false;
  return message.statusMessage === "delivered" || message.statusMessage === "read";
}
