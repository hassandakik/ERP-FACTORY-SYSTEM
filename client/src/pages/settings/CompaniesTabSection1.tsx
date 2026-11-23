// Extracted from ./CompaniesTabCompaniesTab.tsx
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { useCompaniesTabState } from "./useCompaniesTabState";

export function CompaniesTabSection1({
  companyForm,
}: {
  companyForm: ReturnType<typeof useCompaniesTabState>["companyForm"];
}) {
  return (
    <FormField
      control={companyForm.control}
      name="companyType"
      render={({ field }) => (
        <FormItem>
          <FormLabel>Company Type</FormLabel>
          <Select
            onValueChange={(value) => {
              field.onChange(value);
              if (value === "properties") companyForm.setValue("parentCompanyId", undefined);
            }}
            value={field.value || "erp"}
          >
            <FormControl>
              <SelectTrigger data-testid="select-company-type">
                <SelectValue placeholder="Select type" />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              <SelectItem value="erp">Normal ERP</SelectItem>
              <SelectItem value="retail">Retail / Variant Inventory</SelectItem>
              <SelectItem value="factory">Factory Production</SelectItem>
              <SelectItem value="properties">Properties</SelectItem>
              <SelectItem value="supplier_partner">Supplier Partner</SelectItem>
            </SelectContent>
          </Select>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
