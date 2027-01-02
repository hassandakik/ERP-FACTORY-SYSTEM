import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierprofitcheckCatalog } from "@/i18n/catalog/supplierprofitcheck";
import type { ProfitModel } from "./SupplierProfitCheckSetupOtwContainerPicker";
import { supplierGroups } from "./supplierGroups";

export function ProfitSupplierPicker({ model }: { model: ProfitModel }) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  const groups = supplierGroups(model.suppliers);
  const current = groups.find(({ records }) => records.some(({ id }) => String(id) === model.supplierId));

  function choose(value: string) {
    if (!value || value === model.supplierId) return;
    model.setSupplierId(value);
    model.setProformaId("");
    model.setSavedProforma(null);
    model.setOtwContainerIds([]);
  }

  return (
    <div className="flex gap-2">
      <Select value={current ? String(current.records[0].id) : ""} onValueChange={choose}>
        <SelectTrigger aria-label={t("supplierprofitcheck.supplier")} data-testid="select-supplier">
          <SelectValue placeholder={t("supplierprofitcheck.selectSupplier")} />
        </SelectTrigger>
        <SelectContent>
          {groups.map(({ label, records }) => (
            <SelectItem key={records[0].id} value={String(records[0].id)}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {current && current.records.length > 1 && (
        <Select value={model.supplierId} onValueChange={choose}>
          <SelectTrigger aria-label={t("supplierprofitcheck.code")} data-testid="select-supplier-code">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {current.records.map(({ id, code }) => (
              <SelectItem key={id} value={String(id)}>
                {code} #{id}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
