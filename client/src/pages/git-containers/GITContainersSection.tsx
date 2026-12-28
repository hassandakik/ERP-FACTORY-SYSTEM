// Extracted from ./GITContainers.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Building2, Globe, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { OTW_COLS } from "./gitContainerTypes";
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
        <Button variant="outline" data-testid="button-otw-columns">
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
