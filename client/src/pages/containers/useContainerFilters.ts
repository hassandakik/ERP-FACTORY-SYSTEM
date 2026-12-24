import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
import { searchAny } from "@shared/searchNormalization";
import { useDebounce } from "@/hooks/use-debounce";
import type { Container } from "@shared/schema";
import { containerDestinationNames } from "./types";

const useView = scopedHistoryViewState("erp-containers");

export function useContainerFilters(allContainers: Container[]) {
  const [searchTerm, setSearchTerm] = useView("searchTerm", "");
  const debouncedSearch = useDebounce(searchTerm, 300);
  const [statusFilter, setStatusFilter] = useView("statusFilter", "OTW");
  const [supplierFilter, setSupplierFilter] = useView<string[]>("supplierFilter", []);
  const [destinationFilter, setDestinationFilter] = useView<string[]>("destinationFilter", []);

  const clearFilters = async () => {
    setStatusFilter("OTW");
    setSupplierFilter([]);
    setDestinationFilter([]);
    setSearchTerm("");
  };

  const containers = allContainers.filter((c) => {
    if (debouncedSearch && !searchAny(debouncedSearch, c.containerNumber)) {
      return false;
    }
    if (statusFilter !== "ALL" && c.status !== statusFilter) {
      return false;
    }
    if (supplierFilter.length > 0 && !supplierFilter.includes(c.supplierId.toString())) {
      return false;
    }
    if (
      destinationFilter.length > 0 &&
      !containerDestinationNames(c).some((name) => destinationFilter.includes(name))
    ) {
      return false;
    }
    return true;
  });

  const destinationNames = Array.from(new Set(allContainers.flatMap((c) => containerDestinationNames(c)))).sort(
    (a, b) => a.localeCompare(b)
  );

  // The Offloaded screen lists container numbers A–Z (with natural number ordering).
  if (statusFilter === "OFFLOADED") {
    containers.sort((a, b) =>
      (a.containerNumber ?? "").localeCompare(b.containerNumber ?? "", undefined, {
        numeric: true,
        sensitivity: "base",
      })
    );
  }

  return {
    searchTerm,
    setSearchTerm,
    statusFilter,
    setStatusFilter,
    supplierFilter,
    setSupplierFilter,
    destinationFilter,
    setDestinationFilter,
    destinationNames,
    containers,
    clearFilters,
  };
}
