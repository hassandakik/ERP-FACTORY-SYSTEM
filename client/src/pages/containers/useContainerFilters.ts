import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
import { searchAny } from "@shared/searchNormalization";
import { useDebounce } from "@/hooks/use-debounce";
import type { Container } from "@shared/schema";
import { containerDestinationNames, type SoldContainer } from "./types";

const useView = scopedHistoryViewState("erp-containers");

export function useContainerFilters(allContainers: Container[], soldContainers: SoldContainer[]) {
  const [searchTerm, setSearchTerm] = useView("searchTerm", "");
  const [soldSearchTerm, setSoldSearchTerm] = useView("soldSearchTerm", "");
  const [otwSearchTerm, setOtwSearchTerm] = useView("otwSearchTerm", "");
  const debouncedSearch = useDebounce(searchTerm, 300);
  const debouncedSoldSearch = useDebounce(soldSearchTerm, 300);
  const debouncedOtwSearch = useDebounce(otwSearchTerm, 300);
  const [statusFilter, setStatusFilter] = useView("statusFilter", "OTW");
  const [supplierFilter, setSupplierFilter] = useView<string[]>("supplierFilter", []);
  const [destinationFilter, setDestinationFilter] = useView<string[]>("destinationFilter", []);
  // OTW Tracking filters
  const [otwLocationFilter, setOtwLocationFilter] = useView("otwLocationFilter", "ALL");
  const [otwSupplierFilter, setOtwSupplierFilter] = useView<string[]>("otwSupplierFilter", []);
  const [otwAgentFilter, setOtwAgentFilter] = useView("otwAgentFilter", "ALL");
  const [otwTransporterFilter, setOtwTransporterFilter] = useView("otwTransporterFilter", "ALL");
  const [otwTruckFilter, setOtwTruckFilter] = useView("otwTruckFilter", "ALL");
  const [otwDocReceivedFilter, setOtwDocReceivedFilter] = useView("otwDocReceivedFilter", "ALL");
  const [otwFreightStatusFilter, setOtwFreightStatusFilter] = useView("otwFreightStatusFilter", "ALL");
  const [otwNotesFilter, setOtwNotesFilter] = useView("otwNotesFilter", "ALL");

  const clearFilters = async () => {
    setStatusFilter("OTW");
    setSupplierFilter([]);
    setDestinationFilter([]);
    setSearchTerm("");
  };

  const otwContainers = allContainers.filter((c) => c.status === "OTW");

  // Extract unique values for OTW filters
  const uniqueOtwLocations = Array.from(
    new Set(otwContainers.map((c) => c.trackingLocation).filter(Boolean) as string[])
  ).sort();
  const uniqueOtwAgents = Array.from(new Set(otwContainers.map((c) => c.agent).filter(Boolean) as string[])).sort();
  const uniqueOtwTransporters = Array.from(
    new Set(otwContainers.map((c) => c.transporter).filter(Boolean) as string[])
  ).sort();
  const uniqueOtwSuppliers = Array.from(new Set(otwContainers.map((c) => c.supplierId))).sort((a, b) => a - b);
  const uniqueOtwTrucks = Array.from(
    new Set(otwContainers.map((c) => c.numberPlate).filter(Boolean) as string[])
  ).sort();

  const filteredOtwContainers = otwContainers.filter((c) => {
    // Search filter
    if (debouncedOtwSearch) {
      if (!searchAny(debouncedOtwSearch, c.containerNumber, c.shopName, c.agent)) {
        return false;
      }
    }
    // Location filter
    if (excludesLocation(otwLocationFilter, c)) {
      return false;
    }
    // Supplier filter
    if (otwSupplierFilter.length > 0 && !otwSupplierFilter.includes(c.supplierId.toString())) {
      return false;
    }
    // Agent filter
    if (excludesAgent(otwAgentFilter, c)) {
      return false;
    }
    // Transporter filter
    if (excludesTransporter(otwTransporterFilter, c)) {
      return false;
    }
    // Truck # filter
    if (excludesTruck(otwTruckFilter, c)) {
      return false;
    }
    // Doc Received filter
    if (otwDocReceivedFilter !== "ALL") {
      const docValue = c.docReceived === true;
      if (otwDocReceivedFilter === "YES" && !docValue) return false;
      if (otwDocReceivedFilter === "NO" && docValue) return false;
    }
    // Freight status filter
    if (otwFreightStatusFilter !== "ALL") {
      const fs = resolveFreightStatus(c);
      if (otwFreightStatusFilter === "NONE" && fs !== "") return false;
      if (otwFreightStatusFilter !== "NONE" && fs !== otwFreightStatusFilter) return false;
    }
    // Notes filter
    return matchesNotesFilter(otwNotesFilter, c);
  });

  const filteredSoldContainers = soldContainers.filter((sale) => {
    if (!debouncedSoldSearch) return true;
    return searchAny(debouncedSoldSearch, sale.containerNumber, sale.customerName);
  });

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
    // Search terms
    searchTerm,
    setSearchTerm,
    soldSearchTerm,
    setSoldSearchTerm,
    otwSearchTerm,
    setOtwSearchTerm,
    // Active filters
    statusFilter,
    setStatusFilter,
    supplierFilter,
    setSupplierFilter,
    destinationFilter,
    setDestinationFilter,
    destinationNames,
    // OTW filters
    otwLocationFilter,
    setOtwLocationFilter,
    otwSupplierFilter,
    setOtwSupplierFilter,
    otwAgentFilter,
    setOtwAgentFilter,
    otwTransporterFilter,
    setOtwTransporterFilter,
    otwTruckFilter,
    setOtwTruckFilter,
    otwDocReceivedFilter,
    setOtwDocReceivedFilter,
    otwFreightStatusFilter,
    setOtwFreightStatusFilter,
    otwNotesFilter,
    setOtwNotesFilter,
    // Unique values for OTW filter dropdowns
    uniqueOtwLocations,
    uniqueOtwAgents,
    uniqueOtwTransporters,
    uniqueOtwSuppliers,
    uniqueOtwTrucks,
    // Computed filtered arrays
    otwContainers,
    filteredOtwContainers,
    filteredSoldContainers,
    containers,
    // Actions
    clearFilters,
  };
}

function matchesNotesFilter(otwNotesFilter: string, c: { trackingDescription: string | null }) {
  if (otwNotesFilter !== "ALL") {
    const hasNotes = !!(c.trackingDescription || "").trim();
    if (otwNotesFilter === "WITH" && !hasNotes) return false;
    if (otwNotesFilter === "WITHOUT" && hasNotes) return false;
  }
  return true;
}

function resolveFreightStatus(c: { freightStatus: string | null }) {
  return (c.freightStatus || "").trim();
}

function excludesTransporter(otwTransporterFilter: string, c: { transporter: string | null }) {
  return otwTransporterFilter !== "ALL" && (c.transporter || "") !== otwTransporterFilter;
}

function excludesLocation(otwLocationFilter: string, c: { trackingLocation: string | null }) {
  return otwLocationFilter !== "ALL" && (c.trackingLocation || "") !== otwLocationFilter;
}

function excludesTruck(otwTruckFilter: string, c: { numberPlate: string | null }) {
  return otwTruckFilter !== "ALL" && (c.numberPlate || "") !== otwTruckFilter;
}

function excludesAgent(otwAgentFilter: string, c: { agent: string | null }) {
  return otwAgentFilter !== "ALL" && (c.agent || "") !== otwAgentFilter;
}
