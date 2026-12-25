// Extracted from ./AccountVoucherCards.tsx
import { formatFixed } from "@/lib/format";
import { useLocation } from "wouter";
import { FileText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccountQueryResult } from "./chatWidgetTypes";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";

// ── Account Query Result Card ────────────────────────────────────────
export function AccountQueryResultCard({ result, onDismiss }: { result: AccountQueryResult; onDismiss: () => void }) {
  const { t, tNode } = useModuleTranslation(chatCatalog);
  const [, setLocation] = useLocation();
  const fmtAmt = (s: string | undefined) =>
    s ? formatNumber(parseFloat(s), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00";

  const headerColor = "border-teal-500/30 bg-teal-500/5";
  const headerBg = "bg-teal-500/10";
  const textColor = "text-teal-700 dark:text-teal-400";

  const goToAccount = () => setLocation(`/accounts?accountId=${result.accountId}`);

  const renderBalance = () => (
    <div className="px-3 py-3">
      <p className="text-xs text-muted-foreground mb-1">{t("chat.currentBalance")}</p>
      <p
        className={`text-2xl font-bold ${(result.balance ?? 0) >= 0 ? "text-foreground" : "text-destructive-soft-foreground"}`}
      >
        {(result.balance ?? 0) < 0 ? "-" : ""}
        {formatFixed(Math.abs(result.balance ?? 0))}
      </p>
      <p className="text-xs text-muted-foreground mt-0.5">
        {(result.balance ?? 0) >= 0 ? t("chat.debitBalanceDr") : t("chat.creditBalanceCr")}
      </p>
    </div>
  );
  return (
    <div className={`mt-2 rounded-md border ${headerColor} overflow-hidden`} data-testid="account-query-result-card">
      <div className={`px-3 py-2 ${headerBg} flex items-center justify-between gap-2`}>
        <div className="flex items-center gap-2">
          <FileText className={`h-4 w-4 ${textColor} shrink-0`} />
          <span className={`text-sm font-semibold ${textColor}`}>
            {result.queryType === "balance" && t("chat.balance", { accountName: String(result.accountName) })}
            {result.queryType === "transactions" && t("chat.transactions", { accountName: String(result.accountName) })}
            {result.queryType === "balance_history" &&
              t("chat.balanceHistory", { accountName: String(result.accountName) })}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-6 text-xs px-2"
            onClick={goToAccount}
            data-testid="button-open-account"
          >
            {t("chat.open")}
          </Button>
          <Button aria-label={t("chat.dismiss")} variant="ghost" size="icon" className="h-5 w-5" onClick={onDismiss}>
            <X className="h-3 w-3" />
          </Button>
        </div>
      </div>
      {result.queryType === "balance" && renderBalance()}

      {result.queryType === "transactions" && (
        <div>
          {!result.transactions || result.transactions.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">{t("chat.noMatching")}</p>
          ) : (
            <div className="divide-y">
              {result.transactions.map((tx, i) => {
                const dr = parseFloat(tx.debitAmount || "0");
                const cr = parseFloat(tx.creditAmount || "0");
                const isDebit = dr > 0;
                const amt = isDebit ? dr : cr;
                return (
                  <div key={`${tx.voucherId}-${i}`} className="px-3 py-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-semibold">{tx.voucherNumber}</span>
                          <span className="text-[11px] text-muted-foreground bg-muted rounded-sm px-1 py-0.5">
                            {tx.voucherType}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                          {tx.description || tx.narration || "—"}
                        </p>
                        <span className="text-[11px] text-muted-foreground">{tx.voucherDate}</span>
                      </div>
                      <div className="text-end shrink-0">
                        <p
                          className={`text-xs font-semibold ${isDebit ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`}
                        >
                          {isDebit ? t("chat.dr") : t("chat.cr")} {fmtAmt(String(amt))}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {result.queryType === "balance_history" && (
        <div>
          {!result.matches || result.matches.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">
              {tNode("chat.noPointFoundWhere", { targetBalance: formatFixed(result.targetBalance ?? 0) })}
            </p>
          ) : (
            <>
              <p className="px-3 pt-2 text-xs text-muted-foreground">
                {tNode("chat.transactionsWhere", { targetBalance: formatFixed(result.targetBalance ?? 0) })}
              </p>
              <BalanceAfterSection matches={result.matches} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

function BalanceAfterSection({ matches }: { matches: NonNullable<AccountQueryResult["matches"]> }) {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <div className="divide-y">
      {matches.map((m, i) => (
        <div key={`${m.voucherId}-${i}`} className="px-3 py-2 flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-semibold">{m.voucherNumber}</span>
              <span className="text-[11px] text-muted-foreground bg-muted rounded-sm px-1 py-0.5">{m.voucherType}</span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{m.description || "—"}</p>
            <span className="text-[11px] text-muted-foreground">{m.voucherDate}</span>
          </div>
          <div className="text-end shrink-0">
            <p className="text-[11px] text-muted-foreground">{t("chat.balanceAfter")}</p>
            <p className="text-xs font-semibold">{formatFixed(m.balanceAfter)}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
