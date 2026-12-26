// Extracted from ./JournalFilters.tsx
/** One field of the All Daybook filters each; the page and the phone sheet show the same fields. */
import { Building2, Filter, Factory, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { TransactionJournalModel } from "../useTransactionJournalModel";
import { SearchField } from "@/components/ui/search-field";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transactionJournalCatalog } from "@/i18n/catalog/transaction-journal";

export function CompanyFilter({ model }: { model: TransactionJournalModel }) {
  const { t: mt } = useModuleTranslation(transactionJournalCatalog);
  return (
    <div className="w-full min-w-0 space-y-1.5 sm:w-auto">
      <Label className="text-[11px] font-semibold text-muted-foreground">{mt("transaction-journal.companies")}</Label>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            className="h-9 w-full min-w-0 justify-between gap-1.5 rounded-lg border-border bg-white/85 px-3 shadow-sm hover:border-primary/40 hover:bg-primary/5 dark:border-white/15 dark:bg-white/[0.04] dark:hover:bg-white/10 sm:w-[158px]"
            data-testid="button-company-filter"
          >
            <Building2 className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate text-start text-xs">
              {model.selectedCos.length === 0
                ? mt("transaction-journal.allCompanies")
                : mt("transaction-journal.selected", { count: String(model.selectedCos.length) })}
            </span>
            <Filter className="h-3 w-3 shrink-0 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-[220px] max-w-[calc(100vw-2rem)]">
          <DropdownMenuLabel>{mt("transaction-journal.selectCompanies")}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem
            checked={model.selectedCos.length === 0}
            onCheckedChange={() => model.setSelectedCos([])}
            data-testid="checkbox-all-companies"
          >
            {mt("transaction-journal.allCompanies")}
          </DropdownMenuCheckboxItem>
          <DropdownMenuSeparator />
          {model.availableCompanies.map((c) => (
            <DropdownMenuCheckboxItem
              key={c.id}
              checked={model.selectedCos.includes(c.id)}
              onCheckedChange={(checked) => {
                model.setSelectedCos((prev) => (checked ? [...prev, c.id] : prev.filter((id) => id !== c.id)));
              }}
              data-testid={`checkbox-company-${c.id}`}
            >
              <span className="truncate">{c.name}</span>
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function VoucherTypeFilter({ model }: { model: TransactionJournalModel }) {
  const { t: mt } = useModuleTranslation(transactionJournalCatalog);
  return (
    <div className="w-full space-y-1.5 sm:w-auto">
      <Label className="text-[11px] font-semibold text-muted-foreground" htmlFor="voucher-type-tj">
        {mt("transaction-journal.voucherType")}
      </Label>
      <Select value={model.voucherType} onValueChange={model.applyVoucherType}>
        <SelectTrigger
          id="voucher-type-tj"
          className="h-9 w-full rounded-lg border-border bg-white/85 shadow-sm dark:border-white/15 dark:bg-white/[0.04] sm:w-[150px]"
          data-testid="select-voucher-type"
        >
          <SelectValue placeholder={mt("transaction-journal.allTypes")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{mt("transaction-journal.allTypes")}</SelectItem>
          <SelectItem value="Offload">{mt("transaction-journal.offload")}</SelectItem>
          <SelectItem value="Import PO">{mt("transaction-journal.importPo")}</SelectItem>
          {(model.voucherTypes || [])
            .filter((t) => t !== "Offload" && t !== "Import PO")
            .map((t) => (
              <SelectItem key={t} value={t}>
                {t}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function CurrencyFilter({ model }: { model: TransactionJournalModel }) {
  const { t: mt } = useModuleTranslation(transactionJournalCatalog);
  return (
    <div className="w-full space-y-1.5 sm:w-auto">
      <Label className="text-[11px] font-semibold text-muted-foreground" htmlFor="currency-tj">
        {mt("transaction-journal.currency")}
      </Label>
      <Select value={model.currency} onValueChange={model.applyCurrency}>
        <SelectTrigger
          id="currency-tj"
          className="h-9 w-full rounded-lg border-border bg-white/85 shadow-sm dark:border-white/15 dark:bg-white/[0.04] sm:w-[112px]"
          data-testid="select-currency"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{mt("transaction-journal.all")}</SelectItem>
          <SelectItem value="USD">USD</SelectItem>
          <SelectItem value="CFA">CFA</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

export function StatusFilter({ model }: { model: TransactionJournalModel }) {
  const { t: mt } = useModuleTranslation(transactionJournalCatalog);
  return (
    <div className="w-full space-y-1.5 sm:w-auto">
      <Label className="text-[11px] font-semibold text-muted-foreground" htmlFor="status-tj">
        {mt("transaction-journal.status")}
      </Label>
      <Select value={model.optionalFilter} onValueChange={model.applyOptionalFilter}>
        <SelectTrigger
          id="status-tj"
          className="h-9 w-full rounded-lg border-border bg-white/85 shadow-sm dark:border-white/15 dark:bg-white/[0.04] sm:w-[138px]"
          data-testid="select-optional"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{mt("transaction-journal.all")}</SelectItem>
          <SelectItem value="active">{mt("transaction-journal.activeOnly")}</SelectItem>
          <SelectItem value="optional">{mt("transaction-journal.optionalOnly")}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

export function FactoryToggle({ model }: { model: TransactionJournalModel }) {
  const { t: mt } = useModuleTranslation(transactionJournalCatalog);
  return (
    <div className="w-full space-y-1.5 sm:w-auto">
      <Label className="text-[11px] font-semibold text-muted-foreground">{mt("transaction-journal.factory")}</Label>
      <div>
        <Button
          variant={model.includeFactory ? "default" : "outline"}
          className="h-9 w-full gap-2 rounded-lg border-primary/25 bg-primary/10 text-primary hover:bg-primary/20 sm:w-auto"
          onClick={model.toggleIncludeFactory}
          data-testid="button-toggle-factory"
        >
          <Factory className="h-4 w-4" />
          {model.includeFactory ? mt("transaction-journal.included") : mt("transaction-journal.excluded")}
        </Button>
      </div>
    </div>
  );
}

export function JournalSearch({ model }: { model: TransactionJournalModel }) {
  const { t: mt } = useModuleTranslation(transactionJournalCatalog);
  return (
    <div className="space-y-1.5 flex-1 min-w-0 w-full md:min-w-[235px] md:w-auto">
      <Label className="text-[11px] font-semibold text-muted-foreground" htmlFor="search-tj">
        {mt("transaction-journal.search")}
      </Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <SearchField
          id="search-tj"
          wrapperClassName="flex-1"
          value={model.searchInput}
          onValueChange={model.setSearchInput}
          onKeyDown={(e) => e.key === "Enter" && model.handleSearch()}
          placeholder={mt("transaction-journal.voucherOrNarration")}
          aria-label={mt("transaction-journal.search")}
          showClear={false}
          className="h-9 rounded-lg border-border bg-white/85 shadow-sm focus-visible:ring-primary dark:border-white/15 dark:bg-white/[0.04]"
          data-testid="input-search"
        />
        <Button
          variant="default"
          className="h-9 w-full shrink-0 rounded-lg px-5 shadow-sm sm:w-auto"
          onClick={model.handleSearch}
          data-testid="button-search"
        >
          {mt("transaction-journal.search")}
        </Button>
        {model.search && (
          <Button variant="ghost" size="icon" onClick={model.clearSearch} data-testid="button-clear-search">
            <X className="h-4 w-4" aria-label={mt("transaction-journal.clearSearch")} />
          </Button>
        )}
      </div>
    </div>
  );
}
