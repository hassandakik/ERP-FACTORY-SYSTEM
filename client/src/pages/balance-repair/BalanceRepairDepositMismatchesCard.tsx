// Extracted from ./BalanceRepair.tsx
import { formatFixed } from "@/lib/format";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ShieldCheck } from "lucide-react";
import { IssueBadge, ModuleBadge } from "./useBalanceRepairState";
import type { useBalanceRepairState } from "./useBalanceRepairState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { balanceRepairCatalog } from "@/i18n/catalog/balance-repair";

export function BalanceRepairDepositMismatchesCard({
  scan,
}: {
  scan: NonNullable<ReturnType<typeof useBalanceRepairState>["scan"]>;
}) {
  const { t, tNode } = useModuleTranslation(balanceRepairCatalog);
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
        <Table mobileLayout="cards">
          <TableHeader>
            <TableRow>
              <TableHead>{t("balance-repair.module")}</TableHead>
              <TableHead>{t("balance-repair.tenant")}</TableHead>
              <TableHead>{t("balance-repair.unit")}</TableHead>
              <TableHead>{t("balance-repair.issue")}</TableHead>
              <TableHead className="text-end">{t("balance-repair.contractAmount")}</TableHead>
              <TableHead className="text-end">{t("balance-repair.voucherAmount")}</TableHead>
              <TableHead className="text-end">{t("balance-repair.fixAction")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {scan.depositFlagMismatches.map((d) => (
              <TableRow key={d.contractId} data-testid={`row-deposit-${d.contractId}`}>
                <TableCell>
                  <ModuleBadge module={d.module} />
                </TableCell>
                <TableCell className="font-medium">{d.tenantName}</TableCell>
                <TableCell className="text-muted-foreground">{d.unitLabel}</TableCell>
                <TableCell>
                  <IssueBadge issue={d.issue} />
                </TableCell>
                <TableCell className="text-end font-mono">{formatFixed(d.guaranteeAmount)}</TableCell>
                <TableCell className="text-end font-mono text-muted-foreground">
                  {d.issue === "AMOUNT_MISMATCH" ? (
                    formatFixed(d.voucherAmount ?? 0)
                  ) : d.issue === "STALE_FLAG" ? (
                    <span className="text-destructive">{t("balance-repair.none")}</span>
                  ) : (
                    formatFixed(d.guaranteeAmount)
                  )}
                </TableCell>
                <TableCell className="text-end text-sm text-muted-foreground">
                  {d.issue === "STALE_FLAG" && (
                    <span className="text-warning-soft-foreground font-medium">
                      {t("balance-repair.resetUnpostedRePost")}
                    </span>
                  )}
                  {d.issue === "MISSING_FLAG" && (
                    <span className="text-success-soft-foreground">{t("balance-repair.setFlagPosted")}</span>
                  )}
                  {d.issue === "AMOUNT_MISMATCH" && (
                    <span>
                      {tNode("balance-repair.sync", {
                        guaranteeAmount: formatFixed(d.guaranteeAmount),
                        voucherAmount: formatFixed(d.voucherAmount ?? 0),
                      })}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
