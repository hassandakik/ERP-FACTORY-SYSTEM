// Extracted from ./ContainersSectionPanel.tsx
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PeriodFilter } from "@/components/ui/period-filter";
import { ChevronDown, Check } from "lucide-react";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { ContainerData } from "@/pages/analyticslegacy/types";

export function ContainersSectionPanelSection1({
  containerPeriodFilter,
  setContainerPeriodFilter,
  containerData,
  reportSupplierIds,
  setReportSupplierIds,
  reportContainerStatus,
  setReportContainerStatus,
  reportAllCompanies,
  setReportAllCompanies,
  userCompanies,
}: {
  containerPeriodFilter: PeriodFilterValue;
  setContainerPeriodFilter: Dispatch<SetStateAction<PeriodFilterValue>>;
  containerData: ContainerData | undefined;
  reportSupplierIds: number[];
  setReportSupplierIds: Dispatch<SetStateAction<number[]>>;
  reportContainerStatus: string;
  setReportContainerStatus: Dispatch<SetStateAction<string>>;
  reportAllCompanies: string;
  setReportAllCompanies: Dispatch<SetStateAction<string>>;
  userCompanies: { companyId: number; companyName: string }[];
}) {
  return (
    <div className="flex flex-wrap gap-4 mb-6 items-end">
      <div className="flex flex-col gap-1.5">
        <Label>Period</Label>
        <PeriodFilter
          value={containerPeriodFilter}
          onChange={setContainerPeriodFilter}
          data-testid="container-report-period-filter"
        />
      </div>
      <div className="flex flex-col gap-1.5 min-w-[160px]">
        <Label>Supplier</Label>
        {(() => {
          const supplierOptions = Array.from(
            new Map(
              (containerData?.containers ?? []).map((c) => [c.supplierId, { id: c.supplierId, name: c.supplierName }])
            ).values()
          ).sort((a, b) => a.name.localeCompare(b.name));
          const label =
            reportSupplierIds.length === 0
              ? "All Suppliers"
              : reportSupplierIds.length === 1
                ? (supplierOptions.find((s) => s.id === reportSupplierIds[0])?.name ?? "1 supplier")
                : `${reportSupplierIds.length} suppliers`;
          return (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="min-w-[160px] justify-between font-normal">
                  <span className="truncate">{label}</span>
                  <ChevronDown className="h-4 w-4 ml-2 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-64 p-2 max-h-72 overflow-y-auto" align="start">
                <button
                  type="button"
                  aria-pressed={reportSupplierIds.length === 0}
                  className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded-sm hover:bg-accent"
                  onClick={() => setReportSupplierIds([])}
                >
                  <Check className={`h-4 w-4 ${reportSupplierIds.length === 0 ? "opacity-100" : "opacity-0"}`} />
                  All Suppliers
                </button>
                <div className="border-t my-1" />
                {supplierOptions.map((supplier) => (
                  <button
                    key={supplier.id}
                    type="button"
                    aria-pressed={reportSupplierIds.includes(supplier.id)}
                    className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded-sm hover:bg-accent"
                    onClick={() =>
                      setReportSupplierIds((prev) =>
                        prev.includes(supplier.id) ? prev.filter((id) => id !== supplier.id) : [...prev, supplier.id]
                      )
                    }
                  >
                    <Check
                      className={`h-4 w-4 shrink-0 ${reportSupplierIds.includes(supplier.id) ? "opacity-100" : "opacity-0"}`}
                    />
                    <span className="truncate">{supplier.name}</span>
                  </button>
                ))}
              </PopoverContent>
            </Popover>
          );
        })()}
      </div>
      <div className="flex flex-col gap-1.5 min-w-[140px]">
        <Label htmlFor="container-status">Status</Label>
        <Select value={reportContainerStatus} onValueChange={setReportContainerStatus}>
          <SelectTrigger id="container-status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Offloaded">Offloaded</SelectItem>
            <SelectItem value="OTW">OTW</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5 min-w-[160px]">
        <Label htmlFor="container-company">Company</Label>
        <Select value={reportAllCompanies} onValueChange={setReportAllCompanies}>
          <SelectTrigger id="container-company">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Companies</SelectItem>
            {userCompanies.map((c) => (
              <SelectItem key={c.companyId} value={String(c.companyId)}>
                {c.companyName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
