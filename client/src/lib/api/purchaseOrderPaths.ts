/** Paths of one purchase order and of the container it belongs to. */
export const purchaseOrderPaths = {
  one: (id: number | string | null) => `/api/purchase-orders/${id}`,
  syncParentVoucher: (id: number | string | null) => `/api/purchase-orders/${id}/sync-parent-voucher`,
  container: (containerId: number | string) => `/api/containers/${containerId}`,
  containerSyncVoucher: (containerId: number | string) => `/api/containers/${containerId}/sync-voucher`,
};
