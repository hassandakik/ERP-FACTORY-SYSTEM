import type { ChangeEvent } from "react";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getErrorDetails } from "@shared/errorUtils";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { ContainerWithSupplier } from "../types";
import { containerCost, num } from "../utils";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import { parseOtwEtaImport } from "./otwEtaCsv";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";

export function useOtwCsvTools(filtered: ContainerWithSupplier[], otwContainers: ContainerWithSupplier[]) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [importing, setImporting] = useState(false);
  // Import rewrites ETAs on existing containers; export stays available to everyone.
  const recordChanges = useExistingRecordChangeAccess();

  function exportCsv() {
    const rows = [["Container #", "Supplier", "ETA (YYYY-MM-DD)", "Status", "Cost", "Freight", "Weight (KG)", "Notes"]];

    for (const container of filtered) {
      rows.push([
        container.containerNumber || "",
        container.supplierName || "",
        container.arrivalDate ? container.arrivalDate.slice(0, 10) : "",
        container.status || "",
        containerCost(container).amount > 0 ? String(containerCost(container).amount) : "",
        num(container.freight) > 0 ? String(num(container.freight)) : "",
        container.totalKg ? String(container.totalKg) : "",
        container.otwNote || "",
      ]);
    }

    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    downloadBlob(
      new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
      exportFileName("containers otw", "csv")
    );
  }

  async function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !recordChanges.allowed) return;

    setImporting(true);
    try {
      const text = await file.text();
      const parsed = parseOtwEtaImport(text, otwContainers);

      let updated = 0;
      let skipped = parsed.skipped;
      for (const { id, eta } of parsed.updates) {
        try {
          await factoryApiRequest("PATCH", `/api/factory/containers/${id}`, { arrivalDate: eta });
          updated++;
        } catch {
          skipped++;
        }
      }

      void queryClient.invalidateQueries({ queryKey: [API.factory.containers.path] });
      toast({
        title: t("factory-containers.importComplete"),
        description: t("factory-containers.etaSUpdatedSkipped", { updated: String(updated), skipped: String(skipped) }),
      });
    } catch (error) {
      toast({
        title: t("factory-containers.importFailed"),
        description: getErrorDetails(error).optionalMessage,
        variant: "destructive",
      });
    } finally {
      setImporting(false);
    }
  }

  return { importing, exportCsv, handleImportFile, canImport: recordChanges.allowed };
}
