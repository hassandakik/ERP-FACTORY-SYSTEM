// Extracted from ./BalanceRepair.tsx
import type { DepositFlagMismatch } from "@/pages/balance-repair/useBalanceRepairState";
import type { DataTableColumn } from "@/components/ui/data-table";
import { formatFixed } from "@/lib/format";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";

import { ShieldCheck } from "lucide-react";
import { IssueBadge, ModuleBadge } from "./useBalanceRepairState";
import type { useBalanceRepairState } from "./useBalanceRepairState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { balanceRepairCatalog, BalanceRepairMessage } from "@/i18n/catalog/balance-repair";

const BALANCE_REPAIR_DEPOSIT_MISMATCHES_CARD_COLUMNS: DataTableColumn<DepositFlagMismatch>[] = [
  {
    id: "module",
    header: <BalanceRepairMessage k="balance-repair.module" />,
    cell: (d) => <ModuleBadge module={d.module} />,
  },
  {
    id: "tenant",
    header: <BalanceRepairMessage k="balance-repair.tenant" />,
    className: "font-medium",
    cell: (d) => d.tenantName,
  },
  {
    id: "unit",
    header: <BalanceRepairMessage k="balance-repair.unit" />,
    className: "text-muted-foreground",
    cell: (d) => d.unitLabel,
  },
  {
    id: "issue",
    header: <BalanceRepairMessage k="balance-repair.issue" />,
    cell: (d) => <IssueBadge issue={d.issue} />,
  },
  {
    id: "contractAmount",
    header: <BalanceRepairMessage k="balance-repair.contractAmount" />,
    numeric: true,
    className: "font-mono",
    cell: (d) => formatFixed(d.guaranteeAmount),
  },
  {
    id: "voucherAmount",
    header: <BalanceRepairMessage k="balance-repair.voucherAmount" />,
    numeric: true,
    className: "font-mono text-muted-foreground",
    cell: (d) =>
      d.issue === "AMOUNT_MISMATCH" ? (
        formatFixed(d.voucherAmount ?? 0)
      ) : d.issue === "STALE_FLAG" ? (
        <span className="text-destructive">
          <BalanceRepairMessage k="balance-repair.none" />
        </span>
      ) : (
        formatFixed(d.guaranteeAmount)
      ),
  },
  {
    id: "fixAction",
    header: <BalanceRepairMessage k="balance-repair.fixAction" />,
    align: "end",
    className: "text-sm text-muted-foreground",
    cell: (d) => (
      <>
        {d.issue === "STALE_FLAG" && (
          <span className="text-warning-soft-foreground font-medium">
            <BalanceRepairMessage k="balance-repair.resetUnpostedRePost" />
          </span>
        )}
        {d.issue === "MISSING_FLAG" && (
          <span className="text-success-soft-foreground">
            <BalanceRepairMessage k="balance-repair.setFlagPosted" />
          </span>
        )}
        {d.issue === "AMOUNT_MISMATCH" && (
          <span>
            <BalanceRepairMessage
              k="balance-repair.sync"
              params={{
                guaranteeAmount: formatFixed(d.guaranteeAmount),
                voucherAmount: formatFixed(d.voucherAmount ?? 0),
              }}
            />
          </span>
        )}
      </>
    ),
  },
];

export function BalanceRepairDepositMismatchesCard({
  scan,
}: {
  scan: NonNullable<ReturnType<typeof useBalanceRepairState>["scan"]>;
}) {
  const { t } = useModuleTranslation(balanceRepairCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5" />
          {t("balance-repair.guaranteeDeposit")}
          <Badge variant="destructive" className="ms-1">
            {scan.depositFlagMismatches.length}
          </Badge>
        </CardTitle>
        <CardDescription className="space-y-1">
          <span className="block">{t("balance-repair.threeTypesIssues")}</span>
          <span className="block text-warning-soft-foreground font-medium">{t("balance-repair.noLedgerEntry")}</span>
          {/* prettier-ignore */}
          <span className="block">
            {t("balance-repair.flagNotSetGuar")}
          </span>
          <span className="block">{t("balance-repair.amountMismatchFlag")}</span>
        </CardDescription>
      </CardHeader>
      <CardContent>
        <DataTable
          columns={BALANCE_REPAIR_DEPOSIT_MISMATCHES_CARD_COLUMNS}
          rows={scan.depositFlagMismatches}
          rowKey={(d) => d.contractId}
          rowProps={(d) => ({ "data-testid": `row-deposit-${d.contractId}` })}
        />
      </CardContent>
    </Card>
  );
}
