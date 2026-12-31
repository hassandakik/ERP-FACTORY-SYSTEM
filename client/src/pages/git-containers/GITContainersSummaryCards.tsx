/** The Containers OTW summary cards. A status card narrows the list to the containers it counts. */
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  DollarSign,
  Package,
  ReceiptText,
  Ship,
  Truck,
  type LucideIcon,
} from "lucide-react";
import type { GitContainerCard } from "@shared/gitContainerCards";
import { StatCard, type StatTone } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog, gitContainersText } from "@/i18n/catalog/git-containers";
import type { useGITContainersState } from "./useGITContainersState";

type CardLook = { icon: LucideIcon; tone: StatTone };

const CARD_LOOKS: Record<GitContainerCard, CardLook> = {
  atSea: { icon: Ship, tone: "info" },
  atPort: { icon: Package, tone: "info" },
  leftDar: { icon: Truck, tone: "info" },
  inTransit: { icon: Truck, tone: "info" },
  arrived: { icon: CheckCircle2, tone: "success" },
  delayed: { icon: Clock, tone: "destructive" },
  overdue: { icon: AlertTriangle, tone: "destructive" },
};

export function gitCardLabel(card: GitContainerCard): string {
  const labels: Record<GitContainerCard, string> = {
    atSea: gitContainersText("git-containers.atSeaOtw"),
    atPort: gitContainersText("git-containers.atPort"),
    leftDar: gitContainersText("git-containers.leftDar"),
    inTransit: gitContainersText("git-containers.inTransit"),
    arrived: gitContainersText("git-containers.arrived"),
    delayed: gitContainersText("git-containers.delayed"),
    overdue: gitContainersText("git-containers.offloadOverdue"),
  };
  return labels[card];
}

export function GITContainersSummaryCards({
  state,
}: {
  state: Pick<
    ReturnType<typeof useGITContainersState>,
    | "arrived"
    | "atPort"
    | "atSea"
    | "cardFilter"
    | "data"
    | "delayed"
    | "filteredContainers"
    | "inTransit"
    | "leftDar"
    | "offloadOverdue"
    | "setCardFilter"
    | "totalCost"
    | "totalTransport"
    | "totalDuty"
  >;
}) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  const { cardFilter, data, setCardFilter } = state;
  const counts: Array<[GitContainerCard, number]> = [
    ["atSea", state.atSea],
    ["atPort", state.atPort],
    ["leftDar", state.leftDar],
    ["inTransit", state.inTransit],
    ["arrived", state.arrived],
    ["delayed", state.delayed],
    ["overdue", state.offloadOverdue],
  ];
  return (
    <div className="grid shrink-0 grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 xl:grid-cols-5">
      <StatCard
        filled
        compact
        title={t("git-containers.active2")}
        value={data?.summary?.total ?? data?.total ?? state.filteredContainers.length}
        icon={Package}
        onClick={() => setCardFilter(null)}
      />
      {counts
        // A chosen card stays on screen at zero, so it can always be turned off.
        .filter(([card, count]) => count > 0 || card === cardFilter)
        .map(([card, count]) => (
          <StatCard
            key={card}
            filled
            compact
            title={gitCardLabel(card)}
            value={count}
            {...CARD_LOOKS[card]}
            selected={card === cardFilter}
            onClick={() => setCardFilter(card === cardFilter ? null : card)}
          />
        ))}
      <MoneyCards {...state} />
    </div>
  );
}

function MoneyCards({
  totalCost,
  totalTransport,
  totalDuty,
}: Pick<ReturnType<typeof useGITContainersState>, "totalCost" | "totalTransport" | "totalDuty">) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <>
      <StatCard
        filled
        compact
        title={t("git-containers.containerCost")}
        value={totalCost}
        icon={DollarSign}
        tone="success"
      />
      <StatCard
        filled
        compact
        title={t("git-containers.transport")}
        value={totalTransport}
        icon={Truck}
        tone="warning"
      />
      <StatCard filled compact title={t("git-containers.duty2")} value={totalDuty} icon={ReceiptText} tone="chart-4" />
    </>
  );
}
