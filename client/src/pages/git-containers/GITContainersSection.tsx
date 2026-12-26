// Extracted from ./GITContainers.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  DollarSign,
  Globe,
  Package,
  Ship,
  SlidersHorizontal,
  Truck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { OTW_COLS } from "./gitContainerTypes";
import { SummaryCard } from "./InlineCells";
import { useGITContainersState } from "./useGITContainersState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog } from "@/i18n/catalog/git-containers";

export function GITContainersPopoverSection({
  colVis,
  otwHiddenCount,
  toggleOtwCol,
}: Pick<ReturnType<typeof useGITContainersState>, "colVis" | "otwHiddenCount" | "toggleOtwCol">) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="default" className="h-10 rounded-xl sm:h-11" data-testid="button-otw-columns">
          <SlidersHorizontal className="h-4 w-4 me-1" />
          {t("git-containers.columns")}
          {otwHiddenCount > 0 && (
            <span className="ms-1 text-xs bg-primary text-primary-foreground rounded-full px-1.5 py-0.5 leading-none">
              {otwHiddenCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={t("git-containers.showHideColumns")} align="end" className="w-52 p-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 px-1">
          {t("git-containers.showHideColumns")}
        </p>
        <div className="space-y-0.5">
          {OTW_COLS.map((col) => (
            <label
              key={col.id}
              className="flex items-center gap-2 px-2 py-1.5 rounded-md hover-elevate cursor-pointer text-sm"
              data-testid={`col-toggle-otw-${col.id}`}
            >
              <Checkbox checked={colVis[col.id]} onCheckedChange={() => toggleOtwCol(col.id)} />
              {col.label}
            </label>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** How many containers are at sea. */
function AtSeaCard({ atSea }: { atSea: number }) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <SummaryCard
      label={t("git-containers.atSeaOtw")}
      value={atSea}
      icon={<Ship className="h-4 w-4 text-blue-600" />}
      accent="bg-blue-100 dark:bg-blue-900/30"
    />
  );
}

export function GITContainersSection({
  arrived,
  atPort,
  atSea,
  data,
  delayed,
  filteredContainers,
  inTransit,
  leftDar,
  offloadOverdue,
  totalCost,
  totalTransport,
  totalDuty,
}: Pick<
  ReturnType<typeof useGITContainersState>,
  | "arrived"
  | "atPort"
  | "atSea"
  | "data"
  | "delayed"
  | "filteredContainers"
  | "inTransit"
  | "leftDar"
  | "offloadOverdue"
  | "totalCost"
  | "totalTransport"
  | "totalDuty"
>) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <div className="grid shrink-0 grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 xl:grid-cols-5">
      <SummaryCard
        label={t("git-containers.active2")}
        value={data?.summary?.total ?? data?.total ?? filteredContainers.length}
        icon={<Package className="h-4 w-4 text-primary" />}
        accent="bg-primary/10"
      />
      {atSea > 0 && <AtSeaCard atSea={atSea} />}
      {atPort > 0 && (
        <SummaryCard
          label={t("git-containers.atPort")}
          value={atPort}
          icon={<Package className="h-4 w-4 text-warning-soft-foreground" />}
          accent="bg-warning-soft"
        />
      )}
      {leftDar > 0 && (
        <SummaryCard
          label={t("git-containers.leftDar")}
          value={leftDar}
          icon={<Truck className="h-4 w-4 text-violet-600" />}
          accent="bg-violet-100 dark:bg-violet-900/30"
        />
      )}
      {inTransit > 0 && (
        <SummaryCard
          label={t("git-containers.inTransit")}
          value={inTransit}
          icon={<Truck className="h-4 w-4 text-indigo-600" />}
          accent="bg-indigo-100 dark:bg-indigo-900/30"
        />
      )}
      {arrived > 0 && (
        <SummaryCard
          label={t("git-containers.arrived")}
          value={arrived}
          icon={<CheckCircle2 className="h-4 w-4 text-success-soft-foreground" />}
          accent="bg-success-soft"
        />
      )}
      {delayed > 0 && (
        <SummaryCard
          label={t("git-containers.delayed")}
          value={delayed}
          icon={<Clock className="h-4 w-4 text-destructive-soft-foreground" />}
          accent="bg-destructive-soft"
        />
      )}
      {offloadOverdue > 0 && (
        <SummaryCard
          label={t("git-containers.offloadOverdue")}
          value={offloadOverdue}
          icon={<AlertTriangle className="h-4 w-4 text-destructive-soft-foreground" />}
          accent="bg-destructive-soft"
        />
      )}
      <SummaryCard
        label={t("git-containers.containerCost")}
        value={totalCost}
        icon={<DollarSign className="h-4 w-4 text-success-soft-foreground" />}
        accent="bg-success-soft"
      />
      <SummaryCard
        label={t("git-containers.transport")}
        value={totalTransport}
        icon={<Truck className="h-4 w-4 text-muted-foreground" />}
      />
      <SummaryCard
        label={t("git-containers.duty2")}
        value={totalDuty}
        icon={<DollarSign className="h-4 w-4 text-muted-foreground" />}
      />
    </div>
  );
}

export function GITContainersSection2({
  allCompanies,
  data,
  restrictedToCurrentCompany,
  setAllCompanies,
  setCompanyFilter,
}: Pick<
  ReturnType<typeof useGITContainersState>,
  "allCompanies" | "data" | "restrictedToCurrentCompany" | "setAllCompanies" | "setCompanyFilter"
>) {
  const { t, tNode } = useModuleTranslation(gitContainersCatalog);
  return (
    <div className="flex shrink-0 items-center gap-2 flex-wrap max-sm:grid max-sm:grid-cols-2 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2">
      <button
        onClick={() => {
          setAllCompanies(false);
          setCompanyFilter("ALL");
        }}
        className={cn(
          "flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold shadow-sm transition-colors",
          !allCompanies
            ? "border-violet-600 bg-violet-600 text-white shadow-violet-500/15"
            : "border-border/80 bg-card/70 text-muted-foreground hover:bg-muted hover:text-foreground"
        )}
        data-testid="button-my-company"
      >
        <Building2 className="h-3.5 w-3.5" />
        {t("git-containers.myCompany")}
      </button>
      {!restrictedToCurrentCompany && (
        <button
          onClick={() => {
            setAllCompanies(true);
            setCompanyFilter("ALL");
          }}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold shadow-sm transition-colors",
            allCompanies
              ? "border-violet-600 bg-violet-600 text-white shadow-violet-500/15"
              : "border-border/80 bg-card/70 text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
          data-testid="button-all-companies"
        >
          <Globe className="h-3.5 w-3.5" />
          {t("git-containers.allAccessibleCompanies")}
        </button>
      )}
      {data && (
        <span className="text-xs text-muted-foreground ms-1 max-sm:col-span-2 max-sm:ms-0">
          {tNode("git-containers.activeContainers", {
            count: Number(data.total),
            total: data.total,
            value: data.mode === "single" && data.companyName ? ` — ${data.companyName}` : "",
            allCompanies: allCompanies && ` ${t("git-containers.monetaryEquivalentsUseThe")}`,
          })}
        </span>
      )}
    </div>
  );
}
