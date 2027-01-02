import { isHiddenPage } from "@shared/hiddenPages";

/** Where a ticket notice leads; nowhere while the Tickets page is hidden. */
export function supportTicketPath(ticketId: number | null, isFactory: boolean): string | null {
  const page = isFactory ? "/factory/tickets" : "/tickets";
  return isHiddenPage(page) ? null : `${page}?ticketId=${ticketId}`;
}
