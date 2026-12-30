/** Paths of one purchase order and of the container it belongs to (one place, so keys match URLs). */
export const PURCHASE_ORDER_PATHS = {
  one: (orderId: number | null) => `/api/purchase-orders/${orderId}`,
  syncParentVoucher: (orderId: number | null) => `/api/purchase-orders/${orderId}/sync-parent-voucher`,
  container: (containerId: number) => `/api/containers/${containerId}`,
  containerVoucherSync: (containerId: number) => `/api/containers/${containerId}/sync-voucher`,
} as const;
