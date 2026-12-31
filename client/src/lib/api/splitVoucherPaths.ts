/** Paths of the split voucher plans of one company. */
export const splitVoucherPaths = {
  plans: "/api/split-voucher-plans",
  cancel: "/api/split-voucher-plans/cancel",
  ofCompany: (companyId: number) => `/api/split-voucher-plans?companyId=${companyId}`,
};
