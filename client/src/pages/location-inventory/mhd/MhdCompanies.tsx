import { useReportControlLabels } from "@/i18n/reportControlLabels";
import { useState } from "react";
import type { Company } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export function MhdCompanies({
  companies,
  ids,
  onChange,
}: {
  companies: Company[];
  ids: number[];
  onChange: (ids: number[]) => void;
}) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  const labels = useReportControlLabels();
  const [search, setSearch] = useState("");
  const selected = companies.filter((c) => ids.includes(c.id));
  const visible = companies.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <Popover onOpenChange={() => setSearch("")}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="max-w-full" aria-label={t("location-inventory.companies")}>
          <span className="truncate">
            {tNode("location-inventory.companies2", {
              value: selected.length === 1 ? selected[0].name : selected.length,
            })}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="max-w-[90vw] p-2 text-sm">
        <Input
          placeholder={labels.search}
          aria-label={labels.search}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="flex justify-between">
          <Button
            variant="ghost"
            size="sm"
            disabled={companies.length > 20}
            onClick={() => onChange(companies.map((c) => c.id))}
          >
            {t("location-inventory.selectAll")}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onChange([])}>
            {t("location-inventory.clearAll")}
          </Button>
        </div>
        {companies.length > 20 && <p>{t("location-inventory.selectUpTo20")}</p>}
        <div className="max-h-[40vh] overflow-auto">
          {visible.map((c) => (
            <label key={c.id} className="flex items-center gap-2 rounded p-2 hover:bg-muted">
              <input
                type="checkbox"
                checked={ids.includes(c.id)}
                disabled={ids.length >= 20 && !ids.includes(c.id)}
                onChange={(e) => onChange(e.target.checked ? [...ids, c.id] : ids.filter((id) => id !== c.id))}
              />
              {c.name}
            </label>
          ))}
          {!visible.length && <p className="p-2">{t("location-inventory.noCompaniesFound")}</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
}
