import type { DataTableColumn } from "@/components/ui/data-table";
import { DataTable } from "@/components/ui/data-table";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FileText, ChevronRight } from "lucide-react";
import { StatementResponse } from "./factorySupplierTypes";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  factorySuppliersCatalog,
  factorySuppliersText,
  FactorySuppliersMessage,
} from "@/i18n/catalog/factory-suppliers";

type LinkedSupplierExposureRow = {
  supplierId: number;
  supplierName: string;
  containerCount: number;
  lastActivity: string | null;
  currencyGroups: Array<{
    currencyCode: string;
    containers: unknown[];
    totalValue: string;
    totalCommission: string;
    totalPaid: string;
    netPayable: string;
    containerCount: number;
  }>;
};

interface LinkedSupplierExposureProps {
  statementData: StatementResponse;
  statementSupplierId: number;
  supplierIncludeOtw: boolean;
  collapsedStmtSections: Set<string>;
  toggleStmtSection: (key: string) => void;
  setStatementReturnToParent: (val: boolean) => void;
  setStatementSupplierId: (id: number | null) => void;
  formatDate: (val: string) => string;
  formatNum: (val: string) => string;
  openFxConversionDialog: (
    fromSupplierId: number,
    toSupplierId: number,
    currencyCode: string,
    netPayable: string,
    totalCommission?: string
  ) => void;
  /** False for read-only company roles: no "Settle to Pool" action. */
  canRecordFxTransfer?: boolean;
}

const CONTAINERS_COLUMN: DataTableColumn<LinkedSupplierExposureRow> = {
  id: "containers",
  header: <FactorySuppliersMessage k="factory-suppliers.containers2" />,
  numeric: true,
  className: "text-sm",
  cell: (group) => group.containerCount,
};

function linkedSupplierExposureColumns({
  setStatementReturnToParent,
  setStatementSupplierId,
  formatDate,
  canRecordFxTransfer,
  openFxConversionDialog,
  statementSupplierId,
  formatNum,
}: {
  setStatementReturnToParent: LinkedSupplierExposureProps["setStatementReturnToParent"];
  setStatementSupplierId: LinkedSupplierExposureProps["setStatementSupplierId"];
  formatDate: LinkedSupplierExposureProps["formatDate"];
  canRecordFxTransfer: LinkedSupplierExposureProps["canRecordFxTransfer"];
  openFxConversionDialog: LinkedSupplierExposureProps["openFxConversionDialog"];
  statementSupplierId: LinkedSupplierExposureProps["statementSupplierId"];
  formatNum: LinkedSupplierExposureProps["formatNum"];
}): DataTableColumn<LinkedSupplierExposureRow>[] {
  return [
    {
      id: "supplier",
      header: factorySuppliersText("factory-suppliers.supplier"),
      className: "font-bold py-3",
      cell: (group) => (
        <button
          onClick={() => {
            setStatementReturnToParent(true);
            setStatementSupplierId(group.supplierId);
          }}
          className="hover:underline text-start"
        >
          {group.supplierName}
        </button>
      ),
    },
    CONTAINERS_COLUMN,
    {
      id: "lastActivity",
      header: factorySuppliersText("factory-suppliers.lastActivity"),
      align: "end",
      className: "text-sm text-muted-foreground",
      cell: (group) => (group.lastActivity ? formatDate(group.lastActivity) : "—"),
    },
    {
      id: "exposureBalances",
      header: factorySuppliersText("factory-suppliers.exposureBalances"),
      align: "end",
      className: "py-2",
      cell: (group) => (
        <div className="space-y-1.5">
          {(group.currencyGroups || [])
            .filter(
              (cg) => Math.abs(parseFloat(cg.netPayable)) > 0.005 || Math.abs(parseFloat(cg.totalCommission)) > 0.005
            )
            .map((cg) => {
              const netPay = parseFloat(cg.netPayable);
              const isOverpaid = netPay < -0.005;
              const ccPrefix = cg.currencyCode !== "USD" ? `${cg.currencyCode} ` : "$";
              const hasComm = parseFloat(cg.totalCommission) > 0;
              return (
                <div key={cg.currencyCode} className="flex flex-col items-end gap-0.5">
                  <div className="flex items-center gap-2">
                    {canRecordFxTransfer && cg.currencyCode !== "USD" && (netPay > 0 || hasComm) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-5 px-1.5 text-[11px]"
                        onClick={() => {
                          const hasBalance = netPay > 0;
                          openFxConversionDialog(
                            group.supplierId,
                            statementSupplierId,
                            cg.currencyCode,
                            hasBalance ? cg.netPayable : "0",
                            cg.totalCommission
                          );
                        }}
                      >
                        <FactorySuppliersMessage k="factory-suppliers.settleToPool" />
                      </Button>
                    )}
                    <span
                      className={`text-sm tabular-nums font-bold ${isOverpaid ? "text-success-soft-foreground" : ""}`}
                    >
                      {isOverpaid
                        ? `${ccPrefix}${formatNum(String(Math.abs(netPay)))} CR`
                        : `${ccPrefix}${formatNum(cg.netPayable)}`}
                    </span>
                    <Badge variant="outline" className="text-[11px] py-0 px-1 font-bold">
                      {cg.currencyCode}
                    </Badge>
                  </div>
                  {hasComm && (
                    <div className="text-[11px] text-destructive font-medium">
                      <FactorySuppliersMessage
                        k="factory-suppliers.inclCommission"
                        params={{ ccPrefix, totalCommission: formatNum(cg.totalCommission) }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      ),
    },
    {
      id: "actions",
      header: "",
      label: factorySuppliersText("factory-suppliers.actions"),
      align: "end",
      headerClassName: "w-12",
      className: "py-2",
      phone: "actions",
      cell: (group) => (
        <Button
          aria-label={factorySuppliersText("factory-suppliers.statement")}
          variant="ghost"
          size="icon"
          onClick={() => {
            setStatementReturnToParent(true);
            setStatementSupplierId(group.supplierId);
          }}
        >
          <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
        </Button>
      ),
    },
  ];
}

export function LinkedSupplierExposure({
  statementData,
  statementSupplierId,
  supplierIncludeOtw,
  collapsedStmtSections,
  toggleStmtSection,
  setStatementReturnToParent,
  setStatementSupplierId,
  formatDate,
  formatNum,
  openFxConversionDialog,
  canRecordFxTransfer = true,
}: LinkedSupplierExposureProps) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <div className="rounded-xl border overflow-hidden">
      <div
        className="flex items-center justify-between gap-2 px-4 py-3 border-b bg-muted/20 cursor-pointer hover-elevate"
        {...activationProps(() => toggleStmtSection("linkedSuppliers"), { role: null })}
      >
        <span className="flex items-center gap-2 flex-1">
          <span className="text-sm font-semibold">{t("factory-suppliers.linkedSupplierExposure")}</span>
          <ChevronRight
            className={`h-4 w-4 text-muted-foreground transition-transform ${collapsedStmtSections.has("linkedSuppliers") ? "" : "rotate-180"}`}
          />
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            const url = `/api/factory/suppliers/${statementSupplierId}/linked-statement/export?includeOtw=${supplierIncludeOtw}`;
            window.open(url, "_blank");
          }}
          data-testid="button-export-linked-statement"
        >
          <FileText className="h-3.5 w-3.5 me-1.5" />
          {t("factory-suppliers.exportExcel")}
        </Button>
      </div>
      {!collapsedStmtSections.has("linkedSuppliers") && (
        <div>
          <div className="table-responsive">
            <DataTable
              columns={linkedSupplierExposureColumns({
                setStatementReturnToParent,
                setStatementSupplierId,
                formatDate,
                canRecordFxTransfer,
                openFxConversionDialog,
                statementSupplierId,
                formatNum,
              })}
              rows={statementData.linkedSupplierGroups || []}
              rowKey={(group) => group.supplierId}
              rowProps={() => ({ className: "hover:bg-muted/30 transition-colors align-top" })}
            />
          </div>
        </div>
      )}
    </div>
  );
}
