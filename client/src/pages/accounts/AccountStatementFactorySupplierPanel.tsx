// Extracted from ./AccountStatementView.tsx
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { STATEMENT_FRAME_CLASS } from "./statementFrame";
import type { Account } from "@/pages/accounts/accountTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function AccountStatementFactorySupplierPanel({
  selectedAccount,
  onClose,
  isBrokerSupplier,
  factoryStatementLoading,
  brokerStatementLoading,
}: {
  selectedAccount: Account;
  onClose: () => void;
  isBrokerSupplier: boolean;
  factoryStatementLoading: boolean;
  brokerStatementLoading: boolean;
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <div className={STATEMENT_FRAME_CLASS}>
      {/* Account info bar */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs text-muted-foreground shrink-0">{t("accounts.account")}</span>
          <span className="font-semibold truncate">{selectedAccount?.name}</span>
          {selectedAccount?.accountId && (
            <Badge variant="outline" className="font-mono text-[11px] shrink-0">
              #{selectedAccount.accountId}
            </Badge>
          )}
        </div>
        <Button
          aria-label={t("accounts.close")}
          size="icon"
          variant="ghost"
          onClick={onClose}
          data-testid="button-close-ledger"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {isBrokerSupplier ? t("accounts.brokerConsolidated") : t("accounts.factorySupplier")}:{" "}
            {selectedAccount?.name}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {factoryStatementLoading || (isBrokerSupplier && brokerStatementLoading) ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t("accounts.noStatementData")}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
