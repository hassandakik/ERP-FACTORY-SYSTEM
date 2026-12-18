import { autoReallocateLoansAccounts } from "../../lib/transporterAllocation";
import type { postBalancedVoucherTx } from "../../services/accounting/centralPostingEngine";
import { triggerIntercompanyNotifications } from "../intercompany-notification/intercompanyNotificationRoutes";

// Best-effort work after the posting commits; neither failure affects the response.
export function startPostedVoucherFollowUps(
  companyId: number,
  posted: Awaited<ReturnType<typeof postBalancedVoucherTx>>
): void {
  triggerIntercompanyNotifications(
    companyId,
    posted.voucher.id,
    posted.voucher.voucherNumber,
    posted.voucher.voucherDate,
    posted.voucher.totalAmount || "0",
    posted.voucher.description,
    posted.entries.map((entry) => entry.ledgerAccountId),
    posted.voucher.voucherType
  ).catch(() => {
    // Notifications are best-effort; the voucher is already posted.
  });

  autoReallocateLoansAccounts(
    companyId,
    posted.entries.map((entry) => entry.ledgerAccountId)
  ).catch(() => {
    // Fire-and-forget FIFO re-allocation; it re-runs on the next posting.
  });
}
