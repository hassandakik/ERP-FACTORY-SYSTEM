/**
 * Stock Transfer Order WhatsApp approval background workers, started once the
 * authoritative server is listening and stopped first on graceful shutdown, so
 * no sweep starts against a pool that is being closed. Each worker also checks
 * its own production activation and kill-switch flags before scheduling.
 */
import {
  startStockTransferOrderWaApprovalWorker,
  stopStockTransferOrderWaApprovalWorker,
} from "../services/stock-transfer-order-whats-app-approval-worker/stockTransferOrderWhatsAppApprovalWorker";
import {
  startStockTransferOrderWaDeliveryWorker,
  stopStockTransferOrderWaDeliveryWorker,
} from "../services/stock-transfer-order-wa-delivery-worker/stockTransferOrderWaDeliveryWorker";

export function startStockTransferOrderWaWorkers(): void {
  // Run only on the authoritative scheduler, honoring production activation kill switch.
  if (process.env.ENABLE_SCHEDULERS === "false") return;
  startStockTransferOrderWaApprovalWorker();
  startStockTransferOrderWaDeliveryWorker();
}

export function stopStockTransferOrderWaWorkers(): void {
  stopStockTransferOrderWaApprovalWorker();
  stopStockTransferOrderWaDeliveryWorker();
}
