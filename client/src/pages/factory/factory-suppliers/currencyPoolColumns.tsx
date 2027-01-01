// Columns of the currency pools table (./CurrencyPools.tsx).
import { formatKg } from "@/lib/format";
import type { CurrencyGroup } from "./factorySupplierTypes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowRightLeft } from "lucide-react";
import { StatementResponse } from "./factorySupplierTypes";
import type { useFactorySuppliersModel } from "./useFactorySuppliersModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, factorySuppliersText } from "@/i18n/catalog/factory-suppliers";
import { type DataTableColumn } from "@/components/ui/data-table";
import { type ReactNode } from "react";

type SuppliersModel = ReturnType<typeof useFactorySuppliersModel>;
type FxConversionForm = SuppliersModel["fxConversionForm"];

export interface CurrencyPoolsProps {
  statementData: StatementResponse;
  statementSupplierId: number;
  collapsedStmtSections: Set<string>;
  toggleStmtSection: (key: string) => void;
  today: string;
  formatNum: (val: string) => string;
  setFxSourceType: (val: "supplier" | "commission" | "both") => void;
  setFxConversionForm: SuppliersModel["setFxConversionForm"];
  setFxConversionOpen: (val: boolean) => void;
  openFxConversionDialog: (
    fromSupplierId: number,
    toSupplierId: number,
    currencyCode: string,
    netPayable: string,
    totalCommission?: string
  ) => void;
  /** False for read-only company roles: no FX settle/transfer actions. */
  canRecordFxTransfer?: boolean;
}

/** How one currency pool settles: its kind, what is still payable and whether the broker pool took it over. */
function poolState(group: CurrencyGroup) {
  const kind = classifyCurrencyGroup(group);
  const netPay = parseFloat(group.netPayable);
  const { ccPrefix, autoSettledFreight } = summarizeFreight(group);
  return { ...kind, netPay, ccPrefix, isAutoSettled: autoSettledFreight > 0.005 && Math.abs(netPay) <= 0.005 };
}

function PoolName({ group }: { group: CurrencyGroup }) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const { hasCommission, isCommissionOnly, isCrossFreightPool, isAutoSettled } = poolState(group);
  return (
    <>
      <Badge variant="outline">{group.currencyCode}</Badge>
      {isCommissionOnly && (
        <span className="ms-2 text-xs text-muted-foreground">{t("factory-suppliers.commission")}</span>
      )}
      {isCrossFreightPool && hasCommission && !isAutoSettled && (
        <span className="ms-2 text-xs text-muted-foreground">{t("factory-suppliers.freightCommission")}</span>
      )}
      {isAutoSettled && (
        <span className="ms-2 text-xs text-muted-foreground">{t("factory-suppliers.freightInBrokerPool")}</span>
      )}
    </>
  );
}

function PoolFreight({ group, formatNum }: { group: CurrencyGroup; formatNum: CurrencyPoolsProps["formatNum"] }) {
  const { ccPrefix, isAutoSettled, netPay } = poolState(group);
  const totalFreight = parseFloat(group.totalFreight || "0");
  if (isAutoSettled) {
    return (
      <span className="text-muted-foreground">
        {ccPrefix}
        {formatNum(String(totalFreight.toFixed(2)))}
      </span>
    );
  }
  const remComm = parseFloat(group.remainingCommission || group.totalCommission || "0");
  const remainingFreight = Math.max(0, netPay - remComm);
  const freightSettled = remainingFreight < totalFreight - 0.005;
  return (
    <span className="text-warning-soft-foreground">
      {freightSettled ? (
        <>
          {ccPrefix}
          {formatNum(String(remainingFreight.toFixed(2)))}
          <span className="text-xs text-muted-foreground ms-1 line-through">
            {formatNum(String(totalFreight.toFixed(2)))}
          </span>
        </>
      ) : (
        <>
          {ccPrefix}
          {formatNum(String(totalFreight.toFixed(2)))}
        </>
      )}
    </span>
  );
}

function PoolBalance({ group, formatNum }: { group: CurrencyGroup; formatNum: CurrencyPoolsProps["formatNum"] }) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const { ccPrefix, isAutoSettled, netPay } = poolState(group);
  if (isAutoSettled)
    return <span className="text-muted-foreground text-sm font-normal">{t("factory-suppliers.inBrokerPool")}</span>;
  // Overpaid
  if (netPay < -0.005)
    return (
      <span className="text-success-soft-foreground">
        {ccPrefix}
        {formatNum(String(Math.abs(netPay)))} CR
      </span>
    );
  return (
    <>
      {ccPrefix}
      {formatNum(group.netPayable)}
    </>
  );
}

export function SettlePoolButton({
  group,
  statementData,
  statementSupplierId,
  today,
  setFxSourceType,
  setFxConversionForm,
  setFxConversionOpen,
}: { group: CurrencyGroup } & Pick<
  CurrencyPoolsProps,
  "statementData" | "statementSupplierId" | "today" | "setFxSourceType" | "setFxConversionForm" | "setFxConversionOpen"
>) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const { hasCommission, isCommissionOnly, isCrossFreightPool, isAutoSettled, netPay } = poolState(group);
  const settles = group.currencyCode !== "USD" || isCommissionOnly || isCrossFreightPool;
  if (isAutoSettled || !settles || !(netPay > 0 || hasCommission)) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      className="ms-2 h-6 px-2 text-xs"
      onClick={() => {
        const hasBalance = netPay > 0;
        const netPayStr = hasBalance ? group.netPayable : "0";
        const toSupId = statementData.supplier.parentId || statementSupplierId;
        let form: FxConversionForm;
        let sourceType: string;
        if (isCrossFreightPool) {
          form = {
            fromSupplierId: statementSupplierId,
            toSupplierId: toSupId,
            selectedCurrency: group.currencyCode,
            amount: netPayStr,
            availableBalance: netPayStr,
            supplierBalance: netPayStr,
            commissionBalance: group.totalCommission,
            fxRateToUsd: group.currencyCode === "USD" ? "1" : "",
            date: today,
            effectiveDate: "",
            notes: hasCommission ? "Freight + commission settlement" : "Freight settlement",
          };
          sourceType = hasCommission ? "both" : "supplier";
        } else {
          const resolveSupplierIdStatementSup = () => ({
            fromSupplierId: statementSupplierId,
            toSupplierId: toSupId,
            selectedCurrency: group.currencyCode,
            amount: hasBalance ? group.netPayable : group.totalCommission,
            availableBalance: hasBalance ? group.netPayable : group.totalCommission,
            supplierBalance: hasBalance ? group.netPayable : "0",
            commissionBalance: group.totalCommission,
            fxRateToUsd: group.currencyCode === "USD" ? "1" : "",
            date: today,
            effectiveDate: "",
            notes: "",
          });
          form = resolveSupplierIdStatementSup();
          sourceType = hasBalance ? "supplier" : "commission";
        }
        setFxConversionForm(form);
        setFxSourceType(sourceType as "supplier" | "commission" | "both");
        setFxConversionOpen(true);
      }}
      data-testid={`button-convert-${group.currencyCode}`}
    >
      <ArrowRightLeft className="h-3 w-3 me-1" />
      {group.currencyCode === "USD" ? t("factory-suppliers.transfer") : t("factory-suppliers.settle")}
    </Button>
  );
}

export function poolColumns(
  t: typeof factorySuppliersText,
  formatNum: CurrencyPoolsProps["formatNum"],
  settleButton: (group: CurrencyGroup) => ReactNode
): DataTableColumn<CurrencyGroup>[] {
  const isFreightPool = (group: CurrencyGroup) => poolState(group).isCrossFreightPool;
  return [
    {
      id: "currency",
      header: t("factory-suppliers.currency"),
      className: "font-semibold",
      cell: (group) => <PoolName group={group} />,
    },
    {
      id: "containers",
      header: t("factory-suppliers.containers2"),
      numeric: true,
      className: "text-sm",
      cell: (group) => (isFreightPool(group) ? "—" : group.containers.length),
    },
    {
      id: "weight",
      header: t("factory-suppliers.totalWeight"),
      numeric: true,
      className: "text-sm",
      cell: (group) => (isFreightPool(group) ? "—" : formatKg(group.totalKg, 0)),
    },
    {
      id: "gross",
      header: t("factory-suppliers.grossValue"),
      numeric: true,
      className: "text-sm font-medium",
      cell: (group) =>
        isFreightPool(group) ? (
          <PoolFreight group={group} formatNum={formatNum} />
        ) : (
          `${poolState(group).ccPrefix}${formatNum(group.totalValue)}`
        ),
    },
    {
      id: "commission",
      header: t("factory-suppliers.commission"),
      numeric: true,
      className: "text-sm text-destructive",
      cell: (group) => renderCommission(group, poolState(group).ccPrefix, formatNum),
    },
    {
      id: "net",
      header: t("factory-suppliers.netPayable"),
      numeric: true,
      className: "text-sm font-bold",
      cell: (group) => (
        <>
          <PoolBalance group={group} formatNum={formatNum} />
          {settleButton(group)}
        </>
      ),
    },
  ];
}

function renderCommission(group: CurrencyGroup, ccPrefix: string, formatNum: (val: string) => string) {
  return parseFloat(group.totalCommission) > 0 ? (
    <span>
      {ccPrefix}
      {formatNum(group.remainingCommission ?? group.totalCommission)}
      {group.remainingCommission != null &&
        parseFloat(group.remainingCommission) < parseFloat(group.totalCommission) && (
          <span className="text-xs text-muted-foreground ms-1 line-through">{formatNum(group.totalCommission)}</span>
        )}
    </span>
  ) : (
    "—"
  );
}

function summarizeFreight(group: CurrencyGroup) {
  const ccPrefix = group.currencyCode !== "USD" ? `${group.currencyCode} ` : "$";
  const autoSettledFreight = parseFloat(group.autoSettledFreight || "0");
  return { ccPrefix, autoSettledFreight };
}

function classifyCurrencyGroup(group: CurrencyGroup) {
  const hasFreight = parseFloat(group.totalFreight || "0") > 0.005;
  const hasCommission = parseFloat(group.totalCommission) > 0.005;
  const noContainers = group.containers.length === 0;
  const isCommissionOnly = noContainers && hasCommission && !hasFreight;
  const isCrossFreightPool = noContainers && hasFreight;
  return { hasCommission, isCommissionOnly, isCrossFreightPool };
}
