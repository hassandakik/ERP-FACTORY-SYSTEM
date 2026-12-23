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

export function FactoryWorkerFormFields({ model }: FactoryWorkersModelProps) {
  const { formData, nationalityOpen, setNationalityOpen, savedNationalities, updateField } = model;

  return (
    <>
      <PersonFormSection title="Identity">
        <PersonField
          id="input-fullName"
          label="Full Name *"
          value={formData.fullName}
          onValueChange={(v) => updateField("fullName", v)}
          data-test
        />
        <PersonField
          id="input-fatherName"
          label="Father Name"
          value={formData.fatherName}
          onValueChange={(v) => updateField("fatherName", v)}
          data-test
        />
        <PersonField
          id="input-nationalId"
          label="National ID"
          value={formData.nationalId}
          onValueChange={(v) => updateField("nationalId", v)}
          data-test
        />
        <PersonField
          id="input-passportNumber"
          label="Passport Number"
          value={formData.passportNumber}
          onValueChange={(v) => updateField("passportNumber", v)}
          data-test
        />
        <PersonField
          id="input-dateOfBirth"
          label="Date of Birth"
          type="date"
          value={formData.dateOfBirth}
          onValueChange={(v) => updateField("dateOfBirth", v)}
          data-test
        />
        <div className="space-y-1">
          <Label className="text-xs" htmlFor="select-gender">
            Gender
          </Label>
          <Select value={formData.gender} onValueChange={(v) => updateField("gender", v)}>
            <SelectTrigger id="select-gender" data-testid="select-gender">
              <SelectValue placeholder="Select" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Male">Male</SelectItem>
              <SelectItem value="Female">Female</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Nationality</Label>
          <Popover open={nationalityOpen} onOpenChange={setNationalityOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                aria-label="Nationality"
                aria-expanded={nationalityOpen}
                className="w-full justify-between font-normal"
                data-testid="input-nationality"
              >
                <span className={formData.nationality ? "" : "text-muted-foreground"}>
                  {formData.nationality || "Select or create…"}
                </span>
                <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent aria-label="Nationality" className="w-[240px] p-0" align="start">
              <Command>
                <CommandInput
                  placeholder="Search or type new…"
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
                        Create "{formData.nationality.trim()}"
                      </button>
                    ) : (
                      <span className="px-3 py-2 text-xs text-muted-foreground">Type to search or create</span>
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
        <div className="space-y-1">
          <Label className="text-xs" htmlFor="select-maritalStatus">
            Marital Status
          </Label>
          <Select value={formData.maritalStatus} onValueChange={(v) => updateField("maritalStatus", v)}>
            <SelectTrigger id="select-maritalStatus" data-testid="select-maritalStatus">
              <SelectValue placeholder="Select" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Single">Single</SelectItem>
              <SelectItem value="Married">Married</SelectItem>
              <SelectItem value="Divorced">Divorced</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </PersonFormSection>
      <PersonFormSection title="Contact">
        <PersonField
          id="input-phone1"
          label="Phone 1"
          value={formData.phone1}
          onValueChange={(v) => updateField("phone1", v)}
          data-test
        />
        <PersonField
          id="input-phone2"
          label="Phone 2"
          value={formData.phone2}
          onValueChange={(v) => updateField("phone2", v)}
          data-test
        />
        <PersonField
          id="input-emergencyContactName"
          label="Emergency Contact Name"
          value={formData.emergencyContactName}
          onValueChange={(v) => updateField("emergencyContactName", v)}
          data-test
        />
        <PersonField
          id="input-emergencyContactPhone"
          label="Emergency Contact Phone"
          value={formData.emergencyContactPhone}
          onValueChange={(v) => updateField("emergencyContactPhone", v)}
          data-test
        />
        <PersonField
          id="input-address"
          label="Address"
          className="space-y-1 sm:col-span-2"
          value={formData.address}
          onValueChange={(v) => updateField("address", v)}
          data-test
        />
        <PersonField
          id="input-city"
          label="City"
          value={formData.city}
          onValueChange={(v) => updateField("city", v)}
          data-test
        />
        <PersonField
          id="input-country"
          label="Country"
          value={formData.country}
          onValueChange={(v) => updateField("country", v)}
          data-test
        />
      </PersonFormSection>
      <FactoryWorkerEmploymentFields formData={formData} updateField={updateField} />
      <PersonFormSection title="Documents">
        <PersonField
          id="input-visaNumber"
          label="Visa Number"
          value={formData.visaNumber}
          onValueChange={(v) => updateField("visaNumber", v)}
          data-test
        />
        <PersonField
          id="input-visaExpiry"
          label="Visa Expiry"
          type="date"
          value={formData.visaExpiry}
          onValueChange={(v) => updateField("visaExpiry", v)}
          data-test
        />
        <PersonField
          id="input-workPermitNumber"
          label="Work Permit No."
          value={formData.workPermitNumber}
          onValueChange={(v) => updateField("workPermitNumber", v)}
          data-test
        />
        <PersonField
          id="input-workPermitExpiry"
          label="Work Permit Expiry"
          type="date"
          value={formData.workPermitExpiry}
          onValueChange={(v) => updateField("workPermitExpiry", v)}
          data-test
        />
        <PersonField
          id="input-bankName"
          label="Bank Name"
          value={formData.bankName}
          onValueChange={(v) => updateField("bankName", v)}
          data-test
        />
        <PersonField
          id="input-bankAccountNumber"
          label="Bank Account No."
          value={formData.bankAccountNumber}
          onValueChange={(v) => updateField("bankAccountNumber", v)}
          data-test
        />
      </PersonFormSection>
      <div>
        <h4 className="mb-3 text-sm font-semibold text-muted-foreground">Notes</h4>
        <Textarea
          aria-label="Notes"
          value={formData.notes}
          onChange={(e) => updateField("notes", e.target.value)}
          rows={3}
          data-testid="input-notes"
        />
      </div>
    </>
  );
}
