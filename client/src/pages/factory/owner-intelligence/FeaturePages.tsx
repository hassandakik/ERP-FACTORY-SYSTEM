import { useState, type ComponentType } from "react";
import { Trash2 } from "lucide-react";
import type { IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import type { ReportRow } from "@shared/factoryIntelligence/report";
import { confirmAction } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { BreakEvenPage } from "./BreakEvenPage";
import { CountForm } from "./CountForm";
import { IntelligencePage } from "./IntelligencePage";
import { PlanningPage } from "./PlanningPage";
import { type BasisChoice, basisParams, PriceBasisSelect, SETTINGS_BASIS } from "./PriceBasisSelect";
import { SimulatorPage } from "./SimulatorPage";
import { TargetsPanel } from "./TargetsPanel";
import { useSuiteCompany } from "./useReport";
import { useSharedWrite } from "./useSharedWrite";

function LiveProfitPage() {
  const [basis, setBasis] = useState<BasisChoice>(SETTINGS_BASIS);
  return (
    <IntelligencePage feature="live-profit" params={basisParams(basis)} onResetFilters={() => setBasis(SETTINGS_BASIS)}>
      {() => ({ controls: <PriceBasisSelect value={basis} onChange={setBasis} /> })}
    </IntelligencePage>
  );
}

function ExpectedActualPage() {
  return (
    <IntelligencePage feature="expected-actual">
      {({ report, onReload }) => ({ forms: <TargetsPanel today={report.period.to} onSaved={onReload} /> })}
    </IntelligencePage>
  );
}

function ReviewButton({ row, onSaved }: { row: ReportRow; onSaved: () => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { busy, send } = useSharedWrite("dead-stock", onSaved);
  const confirmed = row.classification === "Confirmed by Owner";
  if (!confirmed && row.classification !== "Potential Dead Stock" && row.classification !== "At Risk") return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={(event) => {
        event.stopPropagation();
        void send("PUT", "reviews", { articleCode: String(row.key), confirmed: !confirmed, note: null });
      }}
    >
      {confirmed ? t("factory.ownerIntelligence.undo") : t("factory.ownerIntelligence.confirm")}
    </Button>
  );
}

function DeadStockPage() {
  const { t } = useModuleTranslation(factoryCatalog);
  const { privileged } = useSuiteCompany();
  return (
    <IntelligencePage feature="dead-stock">
      {({ onReload }) => ({
        rowActions: privileged
          ? {
              items: {
                header: t("factory.ownerIntelligence.ownerReview"),
                render: (row) => <ReviewButton row={row} onSaved={onReload} />,
              },
            }
          : {},
      })}
    </IntelligencePage>
  );
}

function CountDelete({ row, onSaved }: { row: ReportRow; onSaved: () => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { busy, send } = useSharedWrite("balance-control", onSaved);
  const remove = async () => {
    const sure = await confirmAction({
      title: t("factory.ownerIntelligence.deleteThisCount"),
      confirmText: t("factory.ownerIntelligence.delete"),
      tone: "destructive",
    });
    if (sure) await send("DELETE", `observations/${String(row.id)}`);
  };
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={busy}
      aria-label={t("factory.ownerIntelligence.deleteThisCount2")}
      onClick={() => void remove()}
    >
      <Trash2 className="h-4 w-4" aria-hidden="true" />
    </Button>
  );
}

function CountEntry({ day, costs, onSaved }: { day: string; costs: boolean; onSaved: () => void }) {
  const { busy, send } = useSharedWrite("balance-control", onSaved);
  return <CountForm day={day} costs={costs} busy={busy} onAdd={(count) => send("POST", "observations", count)} />;
}

function ReconciliationPage() {
  const { t } = useModuleTranslation(factoryCatalog);
  const { privileged } = useSuiteCompany();
  return (
    <IntelligencePage feature="balance-control">
      {({ report, onReload }) =>
        privileged
          ? {
              forms: <CountEntry day={report.period.to} costs={!report.costsHidden} onSaved={onReload} />,
              rowActions: {
                observations: {
                  header: t("factory.ownerIntelligence.delete"),
                  render: (row) => <CountDelete row={row} onSaved={onReload} />,
                },
              },
            }
          : {}
      }
    </IntelligencePage>
  );
}

const plain = (feature: IntelligenceFeatureKey) => () => <IntelligencePage feature={feature} />;
const PAGES: Record<IntelligenceFeatureKey, ComponentType> = {
  "owner-dashboard": plain("owner-dashboard"),
  "live-profit": LiveProfitPage,
  "break-even": BreakEvenPage,
  "expected-actual": ExpectedActualPage,
  "price-simulator": SimulatorPage,
  "labor-cost": plain("labor-cost"),
  "stock-aging": plain("stock-aging"),
  "dead-stock": DeadStockPage,
  "production-planning": PlanningPage,
  "balance-control": ReconciliationPage,
};

/** One route component for all ten features; another company starts from its own layout, choices and figures. */
export default function FeaturePage({ feature }: { feature: IntelligenceFeatureKey }) {
  const { companyId } = useSuiteCompany();
  const Page = PAGES[feature];
  return <Page key={`${feature}:${companyId ?? 0}`} />;
}
