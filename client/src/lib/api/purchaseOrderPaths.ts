/** Paths of one purchase order and its container (one place, so keys match URLs). */
export const PURCHASE_ORDER_PATHS = {
  order: (orderId: number | null) => `/api/purchase-orders/${orderId}`,
  syncParentVoucher: (orderId: number | null) => `/api/purchase-orders/${orderId}/sync-parent-voucher`,
  container: (containerId: number) => `/api/containers/${containerId}`,
  containerSyncVoucher: (containerId: number) => `/api/containers/${containerId}/sync-voucher`,
} as const;
