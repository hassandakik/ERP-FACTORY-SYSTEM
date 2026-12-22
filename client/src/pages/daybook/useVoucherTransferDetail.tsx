// Extracted from ./VoucherDetailsDialog.tsx
import { defined } from "@shared/defined";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { VoucherDetailsDialogProps } from "./voucherdetailsdialog/types";
import { API } from "@/lib/api/endpoints";

export function useVoucherTransferDetail(props: VoucherDetailsDialogProps) {
  const { selectedVoucher } = props;
  const isStockTransferType =
    selectedVoucher?.voucherType === "Stock Transfer" ||
    selectedVoucher?.voucherType === "StockTransfer" ||
    selectedVoucher?.voucherType === "Transfer";

  const { data: voucherDetail } = useQuery({
    queryKey: [API.vouchers.root.path, selectedVoucher?.id, "detail-transfer"],
    queryFn: async () => {
      const res = await apiRequest(
        "GET",
        `${API.vouchers.root.path}/${defined(selectedVoucher, "selected voucher").id}`
      );
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!selectedVoucher?.id && isStockTransferType && props.open && !props.crossCompanyPreview,
    staleTime: 30_000,
  });

  const transferDetail = props.crossCompanyPreview
    ? props.crossCompanyPreview.transferData
    : (voucherDetail?.transferData ?? null);
  return { transferDetail, isStockTransferType };
}
