// Extracted from ./GITContainers.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Building2, Globe, SlidersHorizontal } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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
  const showCompanies = (all: boolean) => {
    setAllCompanies(all);
    setCompanyFilter("ALL");
  };
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 max-sm:flex-col max-sm:items-stretch">
      <ToggleGroup aria-label={t("git-containers.company")}>
        <ToggleGroupItem pressed={!allCompanies} onClick={() => showCompanies(false)} data-testid="button-my-company">
          <Building2 className="h-3.5 w-3.5" />
          {t("git-containers.myCompany")}
        </ToggleGroupItem>
        {!restrictedToCurrentCompany && (
          <ToggleGroupItem
            pressed={allCompanies}
            onClick={() => showCompanies(true)}
            data-testid="button-all-companies"
          >
            <Globe className="h-3.5 w-3.5" />
            {t("git-containers.allAccessibleCompanies")}
          </ToggleGroupItem>
        )}
      </ToggleGroup>
      {data && (
        <span className="text-xs text-muted-foreground">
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
