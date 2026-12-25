// Extracted from ./AccountTable.tsx
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function AccountTableToolbar({
  canArrange,
  arranging,
  isSavingOrder,
  onArrangeChange,
  showZeroBalances,
  setShowZeroBalances,
}: {
  canArrange: boolean;
  arranging: boolean;
  isSavingOrder: boolean;
  onArrangeChange: ((next: boolean) => void) | undefined;
  showZeroBalances: boolean;
  setShowZeroBalances: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {canArrange && (
        <Button
          size="sm"
          variant={arranging ? "default" : "outline"}
          disabled={isSavingOrder}
          onClick={() => onArrangeChange?.(!arranging)}
          data-testid="button-arrange-accounts"
        >
          {arranging ? t("accounts.finishArranging") : t("accounts.arrangeAccounts")}
        </Button>
      )}
      {arranging && <span className="text-xs text-muted-foreground">{t("accounts.useArrowsDragRows")}</span>}
      <Button
        variant={showZeroBalances ? "default" : "outline"}
        size="sm"
        className="h-8 text-xs"
        onClick={() => setShowZeroBalances((visible) => !visible)}
        data-testid="button-show-zero-balances"
        aria-pressed={showZeroBalances}
      >
        <span
          aria-hidden="true"
          className={cn(
            "me-2 flex h-3.5 w-7 items-center rounded-full p-0.5 transition-colors",
            showZeroBalances ? "bg-blue-500" : "bg-muted-foreground/30"
          )}
        >
          <span
            className={cn(
              "h-2.5 w-2.5 rounded-full bg-white shadow-sm transition-transform",
              showZeroBalances && "translate-x-3"
            )}
          />
        </span>
        {showZeroBalances ? t("accounts.hide0Balance") : t("accounts.show0Balance")}
      </Button>
    </div>
  );
}
