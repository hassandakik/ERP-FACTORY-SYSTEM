import { lazy, Suspense, useState } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import type { StockTransferFormProps } from "./stocktransferform/types";
import { RetailVoucherTransferForm } from "./stock-transfer-form/RetailVoucherTransferForm";
import { StockTransferFormView } from "./stock-transfer-form/StockTransferHeader";
import { useStockTransferFormModel } from "./stock-transfer-form/useStockTransferFormModel";

const SalesTransfer = lazy(() => import("./sales-transfer/SalesTransfer"));

function TransferModes({ companyId, ...props }: StockTransferFormProps & { companyId: number }) {
  const [mode, setMode] = useState<"normal" | "sales">("normal");
  const [opened, setOpened] = useState(false);
  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-lg bg-muted p-1 text-sm" role="group" aria-label="Transfer type">
        {(["normal", "sales"] as const).map((value) => (
          <button
            type="button"
            key={value}
            aria-pressed={mode === value}
            className="rounded-md px-4 py-2 font-medium aria-pressed:bg-background aria-pressed:shadow-sm"
            onClick={() => {
              setMode(value);
              if (value === "sales") setOpened(true);
            }}
          >
            {value === "sales" ? "Sales Transfer" : "Normal Transfer"}
          </button>
        ))}
      </div>
      <div hidden={mode !== "normal"}>
        <StandardStockTransferForm {...props} />
      </div>
      {opened && (
        <div hidden={mode !== "sales"}>
          <Suspense fallback={<p>Loading sales transfer…</p>}>
            <SalesTransfer companyId={companyId} />
          </Suspense>
        </div>
      )}
    </div>
  );
}

function StandardStockTransferForm(props: StockTransferFormProps) {
  const model = useStockTransferFormModel(props);
  return <StockTransferFormView model={model} />;
}

export function StockTransferForm(props: StockTransferFormProps) {
  const { selectedCompany } = useCompany();
  // A retail variant ID is NOT an ERP stockItemId. Editing an existing legacy
  // voucher still uses the original form, but new retail transfers operate on
  // the retail stock ledger and its exact barcode/color/size variants.
  if (selectedCompany?.companyType === "retail" && !props.voucherIdToEdit) {
    return <RetailVoucherTransferForm isPOS={props.isPOS} />;
  }
  if (selectedCompany?.companyType === "erp" && !props.isPOS && !props.voucherIdToEdit) {
    return <TransferModes key={selectedCompany.id} companyId={selectedCompany.id} {...props} />;
  }
  return <StandardStockTransferForm {...props} />;
}
