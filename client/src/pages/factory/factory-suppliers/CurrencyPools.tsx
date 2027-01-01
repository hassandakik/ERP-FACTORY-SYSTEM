import { Button } from "@/components/ui/button";
import { ArrowRightLeft } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";
import { DataTable } from "@/components/ui/data-table";
import { type CurrencyPoolsProps, SettlePoolButton, poolColumns } from "./currencyPoolColumns";

export function CurrencyPools({
  statementData,
  statementSupplierId,
  collapsedStmtSections,
  toggleStmtSection,
  today,
  formatNum,
  setFxSourceType,
  setFxConversionForm,
  setFxConversionOpen,
  openFxConversionDialog,
  canRecordFxTransfer = true,
}: CurrencyPoolsProps) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <div className="rounded-xl border overflow-hidden">
      <div className="flex items-center justify-between gap-2 flex-wrap px-4 py-3 border-b bg-muted/20">
        <CurrencyPoolsSection toggleStmtSection={toggleStmtSection} />
        {canRecordFxTransfer &&
          statementData.currencyGroups.some(
            (g) => g.currencyCode !== "USD" && (parseFloat(g.netPayable) > 0 || parseFloat(g.totalCommission) > 0)
          ) && (
            <SettleFxToBrokerButton
              statementData={statementData}
              statementSupplierId={statementSupplierId}
              setFxSourceType={setFxSourceType}
              openFxConversionDialog={openFxConversionDialog}
            />
          )}
      </div>
      {!collapsedStmtSections.has("currencyPools") && (
        <div>
          <DataTable
            columns={poolColumns(t, formatNum, (group) => {
              if (canRecordFxTransfer)
                return (
                  <SettlePoolButton
                    group={group}
                    statementData={statementData}
                    statementSupplierId={statementSupplierId}
                    today={today}
                    setFxSourceType={setFxSourceType}
                    setFxConversionForm={setFxConversionForm}
                    setFxConversionOpen={setFxConversionOpen}
                  />
                );
              return null;
            })}
            rows={statementData.currencyGroups}
            rowKey={(group) => group.currencyCode}
            wrapperClassName="rounded-none border-0"
          />
        </div>
      )}
    </div>
  );
}

function CurrencyPoolsSection({ toggleStmtSection }: { toggleStmtSection: CurrencyPoolsProps["toggleStmtSection"] }) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <button
      type="button"
      className="flex items-center gap-2 cursor-pointer hover-elevate rounded-sm px-1 py-0.5 flex-1 text-start"
      onClick={() => toggleStmtSection("currencyPools")}
    >
      <span className="text-sm font-semibold">{t("factory-suppliers.currencyPools")}</span>
    </button>
  );
}

function SettleFxToBrokerButton({
  statementData,
  statementSupplierId,
  setFxSourceType,
  openFxConversionDialog,
}: {
  statementData: CurrencyPoolsProps["statementData"];
  statementSupplierId: CurrencyPoolsProps["statementSupplierId"];
  setFxSourceType: CurrencyPoolsProps["setFxSourceType"];
  openFxConversionDialog: CurrencyPoolsProps["openFxConversionDialog"];
}) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        const firstNonUsd = statementData.currencyGroups.find(
          (g) => g.currencyCode !== "USD" && (parseFloat(g.netPayable) > 0 || parseFloat(g.totalCommission) > 0)
        );
        if (firstNonUsd && statementSupplierId) {
          const hasBalance = parseFloat(firstNonUsd.netPayable) > 0;
          setFxSourceType(hasBalance ? "supplier" : "commission");
          const toId = statementData.supplier.parentId || statementSupplierId;
          openFxConversionDialog(
            statementSupplierId,
            toId,
            firstNonUsd.currencyCode,
            hasBalance ? firstNonUsd.netPayable : "0",
            firstNonUsd.totalCommission
          );
        }
      }}
      data-testid="button-fx-convert"
    >
      <ArrowRightLeft className="h-3.5 w-3.5 me-1.5" />
      {statementData.supplier.parentId ? t("factory-suppliers.settleFxToBroker") : t("factory-suppliers.settleFxToEur")}
    </Button>
  );
}
