import { downloadBlob } from "@/lib/downloadBlob";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import { ArrowLeft, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportFileName } from "@/lib/exportFile";
import { searchAny } from "@shared/searchNormalization";
import { Skeleton } from "@/components/ui/skeleton";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { POSContainerDetailView, type PosContainerDetailResponse } from "./POSContainerDetailView";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";

async function loadContainerDetail(id: string): Promise<PosContainerDetailResponse> {
  const response = await fetch(`/api/pos/containers-otw/${encodeURIComponent(id)}`, {
    credentials: "include",
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || posText("pos.failedToLoadContainer"));
  return body;
}

export default function POSContainerDetail() {
  const { t } = useModuleTranslation(posCatalog);

  const params = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const containerId = params.id;

  const { data, isLoading, isError, error } = useQuery<PosContainerDetailResponse>({
    queryKey: ["/api/pos/containers-otw/detail", containerId],
    queryFn: () => loadContainerDetail(containerId),
    enabled: Boolean(containerId),
    staleTime: 30_000,
  });

  const filteredItems = useMemo(() => {
    if (!data) return [];
    if (!search.trim()) return data.items;
    return data.items.filter((item) => searchAny(search, item.itemCode, item.itemName));
  }, [data, search]);

  async function exportNoCostNoFreight() {
    if (!data) return;
    try {
      const { ExcelJS } = await import("@/lib/excelHelper");
      const supplierLabel = data.container.supplierCode || data.container.supplierName || "";
      const containerNumber = data.container.containerNumber || "";
      const truckNumber = data.container.numberPlate || "";

      // Match the ERP container No Cost / Freight export format exactly.
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Container Items");

      // Column definitions: NO | BARCODE (hidden) | DESCRIPTION | Q'TY
      ws.columns = [
        { key: "no", width: 6 },
        { key: "bc", width: 20, hidden: true },
        { key: "desc", width: 70 },
        { key: "qty", width: 18 },
      ];

      // Row 1: supplier label (merged A1:D1)
      ws.addRow([supplierLabel, "", "", ""]);
      ws.mergeCells("A1:D1");
      const r1 = ws.getRow(1);
      r1.height = 28;
      r1.eachCell((cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1B2A4A" } };
        cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 13 };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = {
          top: { style: "thin" },
          bottom: { style: "thin" },
          left: { style: "thin" },
          right: { style: "thin" },
        };
      });

      // Row 2: container (A2:C2) + truck (D2)
      ws.addRow([`CONTAINER: ${containerNumber}`, "", "", `TRUCK: ${truckNumber}`]);
      ws.mergeCells("A2:C2");
      const r2 = ws.getRow(2);
      r2.height = 22;
      r2.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFBDD7EE" } };
        cell.font = { bold: true, size: 11 };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = {
          top: { style: "thin" },
          bottom: { style: "thin" },
          left: { style: "thin" },
          right: { style: "thin" },
        };
      });

      // Row 3: column headers
      ws.addRow(["NO", "BARCODE", "DESCRIPTION", "Q'TY"]);
      const r3 = ws.getRow(3);
      r3.eachCell((cell, colNum) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2E3B4E" } };
        cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
        cell.alignment = {
          horizontal: colNum === 3 ? "left" : "center",
          vertical: "middle",
        };
        cell.border = {
          top: { style: "thin" },
          bottom: { style: "thin" },
          left: { style: "thin" },
          right: { style: "thin" },
        };
      });

      // Rows 4+: line items
      data.items.forEach((item, index) => {
        const rowNumber = index + 1;
        const isEven = rowNumber % 2 === 0;
        const row = ws.addRow([
          rowNumber,
          item.itemCode || "",
          item.itemName || "",
          Number.parseFloat(item.quantity) || 0,
        ]);
        row.eachCell({ includeEmpty: true }, (cell, colNum) => {
          if (isEven) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F6FC" } };
          }
          cell.alignment = {
            horizontal: colNum === 3 ? "left" : "center",
            vertical: "middle",
            wrapText: colNum === 3,
          };
          cell.border = {
            top: { style: "thin" },
            bottom: { style: "thin" },
            left: { style: "thin" },
            right: { style: "thin" },
          };
          cell.font = { size: 10 };
        });
      });

      ws.views = [{ state: "frozen", xSplit: 0, ySplit: 3 }];

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      downloadBlob(blob, exportFileName(`container ${containerNumber} no cost`, "xlsx"));

      toast({
        title: t("pos.pOSContainerDetail.noCostExportDownloaded"),
        description: t("pos.pOSContainerDetail.theFileUsesTheSameLayout"),
      });
    } catch (exportError) {
      toast({
        title: t("pos.pOSContainerDetail.exportFailed"),
        description: exportError instanceof Error ? exportError.message : t("pos.unableToCreateExcel"),
        variant: "destructive",
      });
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4 p-3 sm:p-4" data-testid="pos-container-detail-loading">
        <Skeleton className="h-12 w-80 max-w-full" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex min-h-72 items-center justify-center p-4 text-center">
        <div>
          <Package className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 font-medium">{t("pos.pOSContainerDetail.containerUnavailable")}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {error instanceof Error ? error.message : t("pos.containerNotFound")}
          </p>
          <Button variant="outline" className="mt-4" onClick={() => setLocation("/pos-containers")}>
            <ArrowLeft className="me-2 h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
            {t("pos.pOSContainerDetail.backToContainers")}
          </Button>
        </div>
      </div>
    );
  }

  const supplier = data.container.supplierCode || data.container.supplierName || "—";

  return (
    <POSContainerDetailView
      data={data}
      exportNoCostNoFreight={exportNoCostNoFreight}
      supplier={supplier}
      formatDisplayDate={formatDisplayDate}
      search={search}
      setSearch={setSearch}
      filteredItems={filteredItems}
    />
  );
}
