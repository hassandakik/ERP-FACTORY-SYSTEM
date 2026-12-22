import { Redirect } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { StockTransferOrderView } from "./StockTransferOrderView";
import { useStockTransferOrderModel } from "./useStockTransferOrderModel";

interface StockTransferOrderProps {
  onSwitchToNormalView?: () => void;
}

function StockTransferOrderEditor({ onSwitchToNormalView }: StockTransferOrderProps) {
  const model = useStockTransferOrderModel();
  return <StockTransferOrderView model={model} onSwitchToNormalView={onSwitchToNormalView} />;
}

export default function StockTransferOrder(props: StockTransferOrderProps = {}) {
  const { selectedCompany } = useCompany();
  // Retail uses the Stock Transfer voucher tab instead of the Transfer Order editor.
  if (selectedCompany?.companyType === "retail") {
    return <Redirect replace to="/vouchers?tab=transfer" />;
  }
  return (
    <StockTransferOrderEditor
      key={`${selectedCompany?.id ?? "none"}:${new URLSearchParams(window.location.search).get("edit") ?? "new"}`}
      {...props}
    />
  );
}
