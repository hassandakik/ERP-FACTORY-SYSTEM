import { calculateErpOperatingBridge } from "@shared/erpNetPositionReconciliation";
import type { NetProfitData } from "../../netprofitdetails/NetProfitDetailsTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

type NotesProps = {
  data: NetProfitData;
  source: NonNullable<NetProfitData["erpReconciliation"]>;
  bridge: ReturnType<typeof calculateErpOperatingBridge>;
  stale: boolean;
  dated: boolean;
  provisional: boolean;
};

function ProvisionalEvidenceNote({ data, source, stale, dated }: Omit<NotesProps, "bridge" | "provisional">) {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  return (
    <p className="text-xs text-muted-foreground">
      {tNode("analytics.dashMeansSource", {
        value: stale ? `${t("analytics.netPositionUsing")} ` : "",
        value2: dated ? `${t("analytics.liveOnlyCostOpening")} ` : "",
        value3: source.legacyMixingLineCount > 0 ? `${t("analytics.legacyMixingLinesUse")} ` : "",
        value4: source.missingMixingDocumentCount > 0 ? `${t("analytics.someMixingVouchers")} ` : "",
        value5: data.currency?.totalsProvisional ? `${t("analytics.historicalCurrency")} ` : "",
        value6: source.inventoryQuantityMismatchCount ? `${t("analytics.inventoryQuantities")} ` : "",
      })}
    </p>
  );
}

/** Footnotes explaining unexplained movements and provisional evidence in the reconciliation. */
export function AnalyticsNetPositionReconciliationNotes({ provisional, bridge, ...props }: NotesProps) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const { source } = props;
  return (
    <>
      {bridge.otherBalanceSheetMovements !== 0 && (
        <p className="text-xs text-destructive" role="status">
          {t("analytics.unexplainedOther")}
        </p>
      )}
      {provisional && <ProvisionalEvidenceNote {...props} />}
      {source.unpostedSupplierOpeningDifference != null && (
        <p className="text-xs text-muted-foreground">{t("analytics.supplierOpening")}</p>
      )}
      <p className="text-xs text-muted-foreground">{t("analytics.reconciliationOnly")}</p>
    </>
  );
}
