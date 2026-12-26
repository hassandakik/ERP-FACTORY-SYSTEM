import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useCompany } from "@/contexts/CompanyContext";
import Vouchers from "@/pages/Vouchers";
import FactoryRefStockTransfer, { useRefTransferOptions } from "./FactoryRefStockTransfer";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

function FactoryVoucherWorkspace({ companyId }: { companyId: number }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const [transfer, setTransfer] = useState(false);
  const options = useRefTransferOptions(companyId);
  return (
    <div className="space-y-4">
      {options.data && (
        <div className="flex flex-wrap gap-2">
          <Button variant={!transfer ? "default" : "outline"} onClick={() => setTransfer(false)}>
            {t("factory-stock.vouchers")}
          </Button>
          <Button variant={transfer ? "default" : "outline"} onClick={() => setTransfer(true)}>
            {t("factory-stock.stockTransfer2")}
          </Button>
        </div>
      )}
      {transfer && options.data ? (
        <FactoryRefStockTransfer companyId={companyId} options={options.data} />
      ) : (
        <Vouchers />
      )}
    </div>
  );
}

export default function FactoryVouchers() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id ?? 0;
  return <FactoryVoucherWorkspace key={companyId} companyId={companyId} />;
}
