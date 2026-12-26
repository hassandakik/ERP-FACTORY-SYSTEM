import { Check, ChevronsUpDown, PlusCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

import { PersonField } from "../people/PersonField";
import { PersonFormSection } from "../people/PersonFormDialog";
import { FactoryWorkerEmploymentFields, type FactoryWorkersModelProps } from "./FactoryWorkerEmploymentFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

function MaritalStatusField({ model }: FactoryWorkersModelProps) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { formData, updateField } = model;
  return (
    <div className="space-y-1">
      <Label className="text-xs" htmlFor="select-maritalStatus">
        {t("factory-staff.maritalStatus")}
      </Label>
      <Select value={formData.maritalStatus} onValueChange={(v) => updateField("maritalStatus", v)}>
        <SelectTrigger id="select-maritalStatus" data-testid="select-maritalStatus">
          <SelectValue placeholder={t("factory-staff.select")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="Single">{t("factory-staff.single")}</SelectItem>
          <SelectItem value="Married">{t("factory-staff.married")}</SelectItem>
          <SelectItem value="Divorced">{t("factory-staff.divorced")}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

export function FactoryWorkerFormFields({ model }: FactoryWorkersModelProps) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const { formData, nationalityOpen, setNationalityOpen, savedNationalities, updateField } = model;

  return (
    <>
      <PersonFormSection title={t("factory-staff.identity")}>
        <PersonField
          id="input-fullName"
          label={t("factory-staff.fullName")}
          value={formData.fullName}
          onValueChange={(v) => updateField("fullName", v)}
          data-test
        />
        <PersonField
          id="input-fatherName"
          label={t("factory-staff.fatherName")}
          value={formData.fatherName}
          onValueChange={(v) => updateField("fatherName", v)}
          data-test
        />
        <PersonField
          id="input-nationalId"
          label={t("factory-staff.nationalId")}
          value={formData.nationalId}
          onValueChange={(v) => updateField("nationalId", v)}
          data-test
        />
        <PersonField
          id="input-passportNumber"
          label={t("factory-staff.passportNumber")}
          value={formData.passportNumber}
          onValueChange={(v) => updateField("passportNumber", v)}
          data-test
        />
        <PersonField
          id="input-dateOfBirth"
          label={t("factory-staff.dateOfBirth")}
          type="date"
          value={formData.dateOfBirth}
          onValueChange={(v) => updateField("dateOfBirth", v)}
          data-test
        />
        <div className="space-y-1">
          <Label className="text-xs" htmlFor="select-gender">
            {t("factory-staff.gender")}
          </Label>
          <Select value={formData.gender} onValueChange={(v) => updateField("gender", v)}>
            <SelectTrigger id="select-gender" data-testid="select-gender">
              <SelectValue placeholder={t("factory-staff.select")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Male">{t("factory-staff.male")}</SelectItem>
              <SelectItem value="Female">{t("factory-staff.female")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">{t("factory-staff.nationality")}</Label>
          <Popover open={nationalityOpen} onOpenChange={setNationalityOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                aria-label={t("factory-staff.nationality")}
                aria-expanded={nationalityOpen}
                className="w-full justify-between font-normal"
                data-testid="input-nationality"
              >
                <span className={formData.nationality ? "" : "text-muted-foreground"}>
                  {formData.nationality || t("factory-staff.selectOrCreate")}
                </span>
                <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent aria-label={t("factory-staff.nationality")} className="w-[240px] p-0" align="start">
              <Command>
                <CommandInput
                  placeholder={t("factory-staff.searchOrTypeNew")}
                  value={formData.nationality}
                  onValueChange={(v) => updateField("nationality", v)}
                />
                <CommandList>
                  <CommandEmpty>
                    {formData.nationality.trim() ? (
                      <button
                        className="flex items-center gap-2 px-3 py-2 text-sm w-full hover-elevate text-start"
                        onClick={() => {
                          updateField("nationality", formData.nationality.trim());
                          setNationalityOpen(false);
                        }}
                        data-testid="btn-create-nationality"
                      >
                        <PlusCircle className="h-4 w-4 text-primary" />
                        {tNode("factory-staff.create", { nationality: formData.nationality.trim() })}
                      </button>
                    ) : (
                      <span className="px-3 py-2 text-xs text-muted-foreground">
                        {t("factory-staff.typeToSearchOr")}
                      </span>
                    )}
                  </CommandEmpty>
                  <CommandGroup>
                    {savedNationalities.map((nat) => (
                      <CommandItem
                        key={nat}
                        value={nat}
                        onSelect={() => {
                          updateField("nationality", nat);
                          setNationalityOpen(false);
                        }}
                      >
                        <Check
                          className={`me-2 h-4 w-4 ${formData.nationality === nat ? "opacity-100" : "opacity-0"}`}
                        />
                        {nat}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </div>
        <MaritalStatusField model={model} />
      </PersonFormSection>
      <PersonFormSection title={t("factory-staff.contact")}>
        <PersonField
          id="input-phone1"
          label={t("factory-staff.phone1")}
          value={formData.phone1}
          onValueChange={(v) => updateField("phone1", v)}
          data-test
        />
        <PersonField
          id="input-phone2"
          label={t("factory-staff.phone2")}
          value={formData.phone2}
          onValueChange={(v) => updateField("phone2", v)}
          data-test
        />
        <PersonField
          id="input-emergencyContactName"
          label={t("factory-staff.emergencyContactName")}
          value={formData.emergencyContactName}
          onValueChange={(v) => updateField("emergencyContactName", v)}
          data-test
        />
        <PersonField
          id="input-emergencyContactPhone"
          label={t("factory-staff.emergencyContactPhone")}
          value={formData.emergencyContactPhone}
          onValueChange={(v) => updateField("emergencyContactPhone", v)}
          data-test
        />
        <PersonField
          id="input-address"
          label={t("factory-staff.address")}
          className="space-y-1 sm:col-span-2"
          value={formData.address}
          onValueChange={(v) => updateField("address", v)}
          data-test
        />
        <PersonField
          id="input-city"
          label={t("factory-staff.city")}
          value={formData.city}
          onValueChange={(v) => updateField("city", v)}
          data-test
        />
        <PersonField
          id="input-country"
          label={t("factory-staff.country")}
          value={formData.country}
          onValueChange={(v) => updateField("country", v)}
          data-test
        />
      </PersonFormSection>
      <FactoryWorkerEmploymentFields formData={formData} updateField={updateField} />
      <PersonFormSection title={t("factory-staff.documents")}>
        <PersonField
          id="input-visaNumber"
          label={t("factory-staff.visaNumber")}
          value={formData.visaNumber}
          onValueChange={(v) => updateField("visaNumber", v)}
          data-test
        />
        <PersonField
          id="input-visaExpiry"
          label={t("factory-staff.visaExpiry")}
          type="date"
          value={formData.visaExpiry}
          onValueChange={(v) => updateField("visaExpiry", v)}
          data-test
        />
        <PersonField
          id="input-workPermitNumber"
          label={t("factory-staff.workPermitNo")}
          value={formData.workPermitNumber}
          onValueChange={(v) => updateField("workPermitNumber", v)}
          data-test
        />
        <PersonField
          id="input-workPermitExpiry"
          label={t("factory-staff.workPermitExpiry")}
          type="date"
          value={formData.workPermitExpiry}
          onValueChange={(v) => updateField("workPermitExpiry", v)}
          data-test
        />
        <PersonField
          id="input-bankName"
          label={t("factory-staff.bankName")}
          value={formData.bankName}
          onValueChange={(v) => updateField("bankName", v)}
          data-test
        />
        <PersonField
          id="input-bankAccountNumber"
          label={t("factory-staff.bankAccountNo")}
          value={formData.bankAccountNumber}
          onValueChange={(v) => updateField("bankAccountNumber", v)}
          data-test
        />
      </PersonFormSection>
      <div>
        <h4 className="mb-3 text-sm font-semibold text-muted-foreground">{t("factory-staff.notes")}</h4>
        <Textarea
          aria-label={t("factory-staff.notes")}
          value={formData.notes}
          onChange={(e) => updateField("notes", e.target.value)}
          rows={3}
          data-testid="input-notes"
        />
      </div>
    </>
  );
}
