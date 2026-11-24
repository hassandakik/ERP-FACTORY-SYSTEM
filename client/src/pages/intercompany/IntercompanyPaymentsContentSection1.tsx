// Extracted from ./IntercompanyPayments.tsx
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { intercompanyVoucherDetailPath } from "@/pages/vouchers/intercompanyTransferPolicy";
import { money } from "./IntercompanyPaymentsTypes";
import type { HistoryPayment } from "@/pages/intercompany/IntercompanyPaymentsTypes";
import type { Company } from "@/contexts/useCompanySelectionState";
import type { UseQueryResult } from "@tanstack/react-query";
import type { Setup } from "@/pages/intercompany/IntercompanyPaymentsTypes";
import type { useIntercompanyPaymentsContentState } from "./useIntercompanyPaymentsContentState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function IntercompanyPaymentsContentSection1({
  row,
  selectedCompany,
  setup,
  companyId,
  voucherCopy,
  setReversing,
  setReverseReceipt,
  setReversePayment,
  setReversalReason,
}: {
  row: HistoryPayment;
  selectedCompany: Company | null;
  setup: UseQueryResult<Setup, Error>;
  companyId: number;
  voucherCopy: ReturnType<typeof useIntercompanyPaymentsContentState>["voucherCopy"];
  setReversing: Dispatch<SetStateAction<number | null>>;
  setReverseReceipt: Dispatch<SetStateAction<boolean>>;
  setReversePayment: Dispatch<SetStateAction<boolean>>;
  setReversalReason: Dispatch<SetStateAction<string>>;
}) {
  return (
    <TableRow>
      <TableCell>{row.paymentDate}</TableCell>
      <TableCell>{row.transferReference}</TableCell>
      <TableCell>
        {row.nativeAmount} {row.currency}
      </TableCell>
      <TableCell>{money(row.baseAmount)}</TableCell>
      <TableCell>{money(row.credit)}</TableCell>
      <TableCell>
        {(() => {
          const href = intercompanyVoucherDetailPath(
            selectedCompany?.companyType ?? "",
            setup.data?.sourceCompanyId ?? 0,
            setup.data?.destinationCompanyId ?? 0,
            companyId,
            row.sourceVoucherId,
            row.destinationVoucherId
          );
          return href ? (
            <Link
              href={href}
              className="text-primary underline-offset-2 hover:underline"
              data-testid={`intercompany-voucher-link-${row.id}`}
            >
              {voucherCopy.viewVoucher} #
              {selectedCompany?.companyType === "properties" ? row.sourceVoucherId : row.destinationVoucherId}
            </Link>
          ) : (
            <span className="text-muted-foreground">{voucherCopy.voucherUnavailable}</span>
          );
        })()}
      </TableCell>
      <TableCell>{row.status}</TableCell>
      <TableCell>
        {row.status === "confirmed" && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setReversing(row.id);
              setReverseReceipt(false);
              setReversePayment(false);
              setReversalReason("");
            }}
          >
            Reverse both vouchers
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}
