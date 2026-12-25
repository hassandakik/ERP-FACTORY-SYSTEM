// Extracted from ./ContainerSpView.tsx
import { Button } from "@/components/ui/button";
import { X, ChevronDown, Filter } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SearchField } from "@/components/ui/search-field";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog } from "@/i18n/catalog/containers";

export function ContainerSpViewFilters({
  searchTerm,
  setSearchTerm,
  statusFilter,
  setStatusFilter,
  supplierFilter,
  setSupplierFilter,
  supplierNames,
}: {
  searchTerm: string;
  setSearchTerm: (v: string) => void;
  statusFilter: "ALL" | "OTW" | "OFFLOADED";
  setStatusFilter: Dispatch<SetStateAction<"ALL" | "OTW" | "OFFLOADED">>;
  supplierFilter: string;
  setSupplierFilter: Dispatch<SetStateAction<string>>;
  supplierNames: string[];
}) {
  const { t } = useModuleTranslation(containersCatalog);
  return (
    <div className="flex flex-wrap gap-2 items-center">
      <SearchField
        value={searchTerm}
        onValueChange={setSearchTerm}
        placeholder={t("containers.searchContainerNumber")}
        wrapperClassName="flex-1 min-w-[220px]"
        data-testid="input-search-container"
      />
      <div className="flex gap-1">
        {(["ALL", "OTW", "OFFLOADED"] as const).map((status) => (
          <Button
            key={status}
            size="sm"
            variant={statusFilter === status ? "default" : "outline"}
            onClick={() => setStatusFilter(status)}
            data-testid={"button-status-" + status.toLowerCase()}
          >
            {status === "ALL" ? t("containers.all") : status === "OTW" ? "OTW" : t("containers.offloaded")}
          </Button>
        ))}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="gap-1" data-testid="select-supplier-filter">
            <Filter className="h-4 w-4" />
            {supplierFilter || t("containers.allSuppliers")}
            <ChevronDown className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onClick={() => setSupplierFilter("")}>{t("containers.allSuppliers")}</DropdownMenuItem>
          {supplierNames.map((name) => (
            <DropdownMenuItem key={name} onClick={() => setSupplierFilter(name)}>
              {name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {(searchTerm || supplierFilter || statusFilter !== "ALL") && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setSearchTerm("");
            setSupplierFilter("");
            setStatusFilter("ALL");
          }}
        >
          <X className="h-4 w-4 me-1" /> {t("containers.clear")}
        </Button>
      )}
    </div>
  );
}
