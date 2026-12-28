import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown } from "lucide-react";
import { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { NumericInput } from "@/components/ui/numeric-input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountingOpenItemsCatalog } from "@/i18n/catalog/accounting-open-items";
import type { Domain } from "./accountingOpenItemsTypes";

type PartyRow = { id: number; name?: string | null; legalName?: string | null; code?: string | null };
type ContractRow = { id: number; locationGroup: string; unitNumber: string; tenantName: string; status: string };
export type OpenItemParty = { id: string; name: string; detail: string };

function partyListUrl(domain: Domain, rentalModule: string): string {
  if (domain === "rentals") return erpEndpoints.rentalContractsForOpenItems(rentalModule);
  if (domain === "factory_supplier") return API.factory.suppliers.path;
  if (domain === "supplier") return API.suppliers.list.path;
  return rentalModule === "FACTORY" ? API.factory.customers.path : API.customers.list.path;
}

function toParties(data: PartyRow[] | { contracts: ContractRow[] }): OpenItemParty[] {
  if (Array.isArray(data))
    return data.map((row) => ({
      id: String(row.id),
      name: row.legalName || row.name || `#${row.id}`,
      detail: row.code ?? "",
    }));
  return data.contracts.map((row) => ({
    id: String(row.id),
    name: row.tenantName,
    detail: [row.locationGroup, row.unitNumber, row.status].filter(Boolean).join(" · "),
  }));
}

/** The customers, suppliers or rental contracts the chosen area can be opened for. */
export function useOpenItemParties(domain: Domain, rentalModule: string) {
  const { selectedCompany } = useCompany();
  return useQuery<PartyRow[] | { contracts: ContractRow[] }, Error, OpenItemParty[]>({
    queryKey: companyQueryKey(partyListUrl(domain, rentalModule), selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    select: toParties,
  });
}

/** The ID typed into the search box, when no listed party has it: lists can leave out older contracts. */
function unlistedId(search: string, parties: OpenItemParty[]): string | undefined {
  const typed = /^#?([1-9]\d*)$/.exec(search.trim())?.[1];
  return parties.some((party) => party.id === typed) ? undefined : typed;
}

function PartyOption({
  party,
  selected,
  onChoose,
}: {
  party: OpenItemParty;
  selected: boolean;
  onChoose: (partyId: string) => void;
}) {
  return (
    <CommandItem
      value={`${party.name} ${party.detail} #${party.id}`}
      onSelect={() => onChoose(party.id)}
      data-testid={`option-open-item-party-${party.id}`}
    >
      <Check className={cn("me-2 h-4 w-4 shrink-0", selected ? "opacity-100" : "opacity-0")} />
      <span className="min-w-0">
        <span className="block truncate">{party.name}</span>
        {party.detail && <span className="block text-xs text-muted-foreground">{party.detail}</span>}
      </span>
    </CommandItem>
  );
}

function PartyIdInput({ id, value, onChange }: { id: string; value: string; onChange: (partyId: string) => void }) {
  const { t } = useModuleTranslation(accountingOpenItemsCatalog);
  return (
    <NumericInput
      id={id}
      min={1}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={t("accounting-open-items.enterId")}
    />
  );
}

/** Search a party by name, or open one by its ID. When the list cannot be loaded, only the ID is asked for. */
export function OpenItemPartyPicker({
  id,
  domain,
  parties,
  value,
  onChange,
}: {
  id: string;
  domain: Domain;
  parties: ReturnType<typeof useOpenItemParties>;
  value: string;
  onChange: (partyId: string) => void;
}) {
  const { t, tNode } = useModuleTranslation(accountingOpenItemsCatalog);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const choose = (partyId: string) => {
    onChange(partyId);
    setSearch("");
    setOpen(false);
  };
  if (parties.isError) return <PartyIdInput id={id} value={value} onChange={onChange} />;
  const listed = parties.data ?? [];
  const chosen = listed.find((party) => party.id === value)?.name ?? (value && `#${value}`);
  const typedId = unlistedId(search, listed);
  const prompt =
    domain === "rentals" ? t("accounting-open-items.chooseContract") : t("accounting-open-items.chooseName");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={parties.isLoading}
          className="w-full justify-between font-normal"
          data-testid="button-open-item-party"
        >
          <span className={cn("min-w-0 truncate", !chosen && "text-muted-foreground")}>{chosen || prompt}</span>
          <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[calc(100vw-2rem)] p-0 sm:w-[360px]">
        <Command>
          <CommandInput
            placeholder={t("accounting-open-items.searchByName")}
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            <CommandEmpty>{t("accounting-open-items.nothingFound")}</CommandEmpty>
            <CommandGroup>
              {listed.map((party) => (
                <PartyOption key={party.id} party={party} selected={party.id === value} onChoose={choose} />
              ))}
              {typedId && (
                <CommandItem value={search} onSelect={() => choose(typedId)} data-testid="option-open-item-typed-id">
                  {tNode("accounting-open-items.openId", { id: typedId })}
                </CommandItem>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
