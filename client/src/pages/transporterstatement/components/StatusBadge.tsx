/**
 * StatusBadge — extracted sub-component.
 *
 * Extracted from TransporterStatement.tsx during the Phase 4 god-file split.
 */
import { StatusBadge as SharedStatusBadge } from "@/components/StatusBadge";
import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transporterstatementCatalog } from "@/i18n/catalog/transporterstatement";

/** Amount calculation stays here; the shared status component owns presentation. */
export function StatusBadge({
  status,
  paidAmount,
  total,
}: {
  status: "unpaid" | "partial" | "paid" | null;
  paidAmount: string | null;
  total: string | null;
}) {
  const { t } = useModuleTranslation(transporterstatementCatalog);
  const fmtAmt = useDisplayUsdNumberFormatter();
  if (!status) return null;
  if (status === "partial") {
    const remaining = parseFloat(total || "0") - parseFloat(paidAmount || "0");
    return (
      <SharedStatusBadge
        status="partial"
        label={t("transporterstatement.partialLeft", { fmtAmt: String(fmtAmt(remaining.toFixed(2))) })}
        showIcon={false}
        className="text-[11px]"
      />
    );
  }
  if (status === "paid") return <SharedStatusBadge status="paid" showIcon={false} className="text-[11px]" />;
  // Unpaid statements stay in the destructive tone this screen always used.
  return (
    <SharedStatusBadge
      status="error"
      label={t("transporterstatement.unpaid")}
      showIcon={false}
      className="text-[11px]"
    />
  );
}
