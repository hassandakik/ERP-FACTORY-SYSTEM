import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Package, FileText, Users, Clock, X, ChevronUp, ChevronDown } from "lucide-react";
import { AlertDigest } from "./chatWidgetTypes";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";

export function AlertsDigest({ onClose, onPrefill }: { onClose: () => void; onPrefill: (text: string) => void }) {
  const { t, tNode } = useModuleTranslation(chatCatalog);
  const [expanded, setExpanded] = useState(false);

  const { data: alerts, isLoading } = useQuery<AlertDigest>({
    queryKey: ["/api/chatbot/alerts"],
    staleTime: 5 * 60 * 1000,
  });

  const totalAlerts =
    (alerts?.lowStock.length ?? 0) +
    (alerts?.openPOs.length ?? 0) +
    (alerts?.overdueCustomers.length ?? 0) +
    (alerts?.pendingPayrolls.length ?? 0);

  if (!isLoading && totalAlerts === 0) return null;
  const renderAlertTriangle = () => (
    <div className="w-full flex items-center justify-between text-warning-soft-foreground font-medium">
      <button
        className="flex flex-1 items-center justify-between ps-3 py-2"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        data-testid="button-toggle-alerts"
      >
        <span className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {isLoading
            ? t("chat.loadingAlerts")
            : t("chat.itemsNeedAttention", { count: Number(totalAlerts), totalAlerts: String(totalAlerts) })}
        </span>
        {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>
      <button
        className="ps-1 pe-3 py-2"
        onClick={onClose}
        data-testid="button-dismiss-alerts"
        title={t("chat.dismiss")}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
  const renderOpenOrders = (digest: NonNullable<typeof alerts>) =>
    digest.openPOs.length > 0 && (
      <div>
        <p className="flex items-center gap-1 text-xs font-semibold text-warning-soft-foreground mb-1">
          <FileText className="h-3 w-3" /> {tNode("chat.openPos", { count: digest.openPOs.length })}
        </p>
        <DetailsSection digest={digest} onPrefill={onPrefill} />
      </div>
    );
  return (
    <div
      className="mx-3 mt-3 mb-1 rounded-md border border-warning-soft-border bg-amber-50/60 dark:bg-amber-950/30 text-sm overflow-hidden"
      data-testid="alerts-digest"
    >
      {renderAlertTriangle()}

      {expanded && !isLoading && alerts && (
        <div className="px-3 pb-3 space-y-2 border-t border-warning-soft-border">
          {alerts.lowStock.length > 0 && (
            <div>
              <p className="flex items-center gap-1 text-xs font-semibold text-warning-soft-foreground mt-2 mb-1">
                <Package className="h-3 w-3" /> {tNode("chat.lowStock", { count: alerts.lowStock.length })}
              </p>
              <ul className="space-y-0.5">
                {alerts.lowStock.slice(0, 4).map((item) => (
                  <li key={item.id} className="text-xs text-muted-foreground flex items-center justify-between gap-2">
                    <span className="truncate">{item.name}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      <span className="text-warning-soft-foreground">
                        {item.qty} / {item.reorderLevel}
                      </span>
                      <button
                        className="text-xs text-primary underline shrink-0"
                        onClick={() => onPrefill(`Record stock adjustment for "${item.name}" (code: ${item.code})`)}
                        data-testid={`alert-action-stock-adj-${item.id}`}
                        title={t("chat.recordAdjustment")}
                      >
                        {t("chat.adjust")}
                      </button>
                    </span>
                  </li>
                ))}
                {alerts.lowStock.length > 4 && (
                  <li className="text-xs text-muted-foreground italic">
                    {tNode("chat.more", { value: alerts.lowStock.length - 4 })}
                  </li>
                )}
              </ul>
            </div>
          )}
          {renderOpenOrders(alerts)}

          {alerts.overdueCustomers.length > 0 && (
            <div>
              <p className="flex items-center gap-1 text-xs font-semibold text-warning-soft-foreground mb-1">
                <Users className="h-3 w-3" />{" "}
                {tNode("chat.customerReceivables", { count: alerts.overdueCustomers.length })}
              </p>
              <ul className="space-y-0.5">
                {alerts.overdueCustomers.slice(0, 3).map((c) => (
                  <li
                    key={c.customerId}
                    className="text-xs text-muted-foreground flex items-center justify-between gap-2"
                  >
                    <span className="truncate">{c.name}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      <span className="text-warning-soft-foreground">
                        ${formatNumber(c.balance, { maximumFractionDigits: 0 })}
                      </span>
                      <button
                        className="text-xs text-primary underline"
                        onClick={() => onPrefill(`Record a payment receipt from customer "${c.name}"`)}
                        data-testid={`alert-action-customer-${c.customerId}`}
                      >
                        {t("chat.receipt")}
                      </button>
                    </span>
                  </li>
                ))}
                {alerts.overdueCustomers.length > 3 && (
                  <li className="text-xs text-muted-foreground italic">
                    {tNode("chat.more", { value: alerts.overdueCustomers.length - 3 })}
                  </li>
                )}
              </ul>
            </div>
          )}

          {alerts.pendingPayrolls.length > 0 && (
            <div>
              <p className="flex items-center gap-1 text-xs font-semibold text-warning-soft-foreground mb-1">
                <Clock className="h-3 w-3" /> {tNode("chat.pendingPayrolls", { count: alerts.pendingPayrolls.length })}
              </p>
              <ul className="space-y-0.5">
                {alerts.pendingPayrolls.map((p) => (
                  <li key={p.id} className="text-xs text-muted-foreground flex items-center justify-between gap-2">
                    <span>
                      {p.periodStart} – {p.periodEnd}
                    </span>
                    <button
                      className="text-xs text-primary underline shrink-0"
                      onClick={() => onPrefill(`Show payroll summary for ${p.periodStart} to ${p.periodEnd}`)}
                      data-testid={`alert-action-payroll-${p.id}`}
                    >
                      {t("chat.details")}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DetailsSection({ digest, onPrefill }: { digest: AlertDigest; onPrefill: (text: string) => void }) {
  const { t, tNode } = useModuleTranslation(chatCatalog);
  return (
    <ul className="space-y-0.5">
      {digest.openPOs.slice(0, 3).map((po) => (
        <li key={po.id} className="text-xs text-muted-foreground flex items-center justify-between gap-2">
          <span>{po.poNumber}</span>
          <button
            className="text-xs text-primary underline shrink-0"
            onClick={() => onPrefill(`Show details for purchase order ${po.poNumber}`)}
            data-testid={`alert-action-po-${po.id}`}
          >
            {t("chat.details")}
          </button>
        </li>
      ))}
      {digest.openPOs.length > 3 && (
        <li className="text-xs text-muted-foreground italic">
          {tNode("chat.more", { value: digest.openPOs.length - 3 })}
        </li>
      )}
    </ul>
  );
}
