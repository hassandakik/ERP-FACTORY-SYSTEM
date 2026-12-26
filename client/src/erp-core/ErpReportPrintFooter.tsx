import { useErpDateFormat } from "./erpDisplay";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

/**
 * Visible in browser print/save-as-PDF only; uses the user's chosen date
 * format and identifies the company and active report period.
 */
export function ErpReportPrintFooter({
  title,
  companyName,
  fromDate,
  toDate,
  generatedAt = new Date(),
}: {
  title: string;
  companyName?: string | null;
  fromDate?: string | null;
  toDate?: string | null;
  generatedAt?: Date;
}) {
  const { tNode, t } = useModuleTranslation(panelsCatalog);
  const { formatDisplayDate, formatDisplayDateTime, formatDisplayTime } = useErpDateFormat();
  // Some embedded/legacy report providers expose only the date formatter.
  // Keep printable reports usable without changing the active user preference.
  const generatedLabel =
    typeof formatDisplayDateTime === "function"
      ? formatDisplayDateTime(generatedAt)
      : `${formatDisplayDate(generatedAt)}${typeof formatDisplayTime === "function" ? `, ${formatDisplayTime(generatedAt)}` : ""}`;
  const period =
    fromDate || toDate
      ? `${fromDate ? formatDisplayDate(fromDate) : t("panels.beginning")} – ${toDate ? formatDisplayDate(toDate) : t("panels.present")}`
      : t("panels.allDates");

  return (
    <footer className="hidden border-t pt-2 text-xs text-muted-foreground print:block" data-erp-print-footer="">
      <span className="font-medium">{title}</span>
      {companyName ? <span> · {companyName}</span> : null}
      <span> · {period}</span>
      <span> {tNode("panels.generated", { generatedLabel })}</span>
    </footer>
  );
}
