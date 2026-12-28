import { useState, type ReactNode } from "react";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useCompany, type Company } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { CompanyStockComparison } from "./CompanyStockComparison";

export function CompanyStockScope({ children, disabled }: { children: ReactNode; disabled: boolean }) {
  const { companies, selectedCompany } = useCompany();
  const options = companies.filter(
    (c) => c.active && c.companyType === "erp" && !hasRolePermission(c.role, "pos.terminal")
  );
  if (disabled || options.length < 2 || !selectedCompany || !options.some((c) => c.id === selectedCompany.id))
    return <>{children}</>;
  return (
    <Scope
      key={JSON.stringify([selectedCompany.id, options.map((c) => [c.id, c.role])])}
      activeId={selectedCompany.id}
      options={options}
    >
      {children}
    </Scope>
  );
}

function Scope({ activeId, options, children }: { activeId: number; options: Company[]; children: ReactNode }) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const [ids, setIds] = useState([activeId]);
  const selected = options.filter((c) => ids.includes(c.id));
  const local = ids.length === 1 && ids[0] === activeId;
  const all = ids.length === options.length;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={local ? "default" : "outline"}
          aria-pressed={local}
          onClick={() => setIds([activeId])}
        >
          {t("location-inventory.companyOnly")}
        </Button>
        <Popover>
          <PopoverTrigger asChild>
            <Button size="sm" variant={!local && !all ? "default" : "outline"}>
              {t("location-inventory.companyChoose")}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="max-h-[50vh] overflow-y-auto p-2">
            {options.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-center gap-3 rounded p-2 hover:bg-muted">
                <input
                  type="checkbox"
                  checked={ids.includes(c.id)}
                  onChange={(e) => setIds(e.target.checked ? [...ids, c.id] : ids.filter((id) => id !== c.id))}
                />
                {c.name}
              </label>
            ))}
          </PopoverContent>
        </Popover>
        <Button
          size="sm"
          variant={all ? "default" : "outline"}
          aria-pressed={all}
          onClick={() => setIds(options.map((c) => c.id))}
        >
          {t("location-inventory.companyAll")}
        </Button>
        {!local && (
          <span className="text-sm text-muted-foreground">
            {selected.map((c) => c.name).join(" · ") || t("location-inventory.companyChoose")}
          </span>
        )}
      </div>
      {local
        ? children
        : ids.length > 0 && <CompanyStockComparison key={ids.join(",")} activeId={activeId} companies={selected} />}
    </>
  );
}
