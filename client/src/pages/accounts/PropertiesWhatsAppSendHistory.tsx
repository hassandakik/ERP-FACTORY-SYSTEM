// Extracted from ./PropertiesWhatsAppStatement.tsx
import { formatDateTime } from "@/lib/format";
import { Label } from "@/components/ui/label";
import type { usePropertiesWhatsAppStatementState } from "./usePropertiesWhatsAppStatementState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function PropertiesWhatsAppSendHistory({
  history,
}: {
  history: ReturnType<typeof usePropertiesWhatsAppStatementState>["history"];
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <div className="space-y-2">
      <Label>{t("accounts.recentDeliveries")}</Label>
      <div className="max-h-32 overflow-y-auto rounded-md border text-xs">
        {history.length === 0 && <p className="p-3 text-muted-foreground">{t("accounts.noStatementSendsYet")}</p>}
        {history.slice(0, 8).map((item, index) => (
          <div key={index} className="flex items-center justify-between gap-3 border-b last:border-0 px-3 py-2">
            <span>
              {item.mode === "scheduled" ? t("accounts.auto") : t("accounts.manual")} ·{" "}
              {formatDateTime(item.created_at)}
            </span>
            <span
              title={item.error || ""}
              className={item.status === "accepted" ? "text-success-soft-foreground" : "text-warning-soft-foreground"}
            >
              {item.status === "accepted" ? t("accounts.acceptedWhatsapp") : item.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
