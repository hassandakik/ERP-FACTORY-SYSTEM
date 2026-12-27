import type { Dispatch, SetStateAction } from "react";
import type { DataTableColumn } from "@/components/ui/data-table";
import { getErrorDetails } from "@shared/errorUtils";
/**
 * MergeStockItemsCard — extracted sub-component.
 *
 * Extracted from DataToolsTab.tsx during the Phase 4 god-file split.
 */
import { useState } from "react";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DataTable } from "@/components/ui/data-table";

import { useToast } from "@/hooks/use-toast";
import { StockItemAutocomplete } from "@/components/StockItemAutocomplete";
import { useQuery } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { Loader2, AlertTriangle, Eye, ArrowLeftRight } from "lucide-react";
import { formatNumber, formatQuantity } from "@/lib/format";

import type { MergePreviewResult } from "../types";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog, settingsDataToolsText } from "@/i18n/catalog/settings-data-tools";

type MergeStockItemsRow = {
  locationId: number;
  locationName: string;
  keptQty: number;
  keptValue: number;
  keptRate: number;
  dupQty: number;
  dupValue: number;
  dupRate: number;
  combinedQty: number;
  combinedValue: number;
  combinedRate: number;
  action: "combine" | "reassign" | "no_change";
};

const MERGE_STOCK_ITEMS_CARD_COLUMNS: DataTableColumn<MergeStockItemsRow>[] = [
  {
    id: "location",
    get header() {
      return settingsDataToolsText("settings-data-tools.location");
    },
    cell: (row) => row.locationName,
  },
  {
    id: "keepQty",
    get header() {
      return settingsDataToolsText("settings-data-tools.keepQty");
    },
    numeric: true,
    cell: (row) => formatQuantity(row.keptQty, 3),
  },
  {
    id: "dupQty",
    get header() {
      return settingsDataToolsText("settings-data-tools.dupQty");
    },
    numeric: true,
    cell: (row) => formatQuantity(row.dupQty, 3),
  },
  {
    id: "combinedQty",
    get header() {
      return settingsDataToolsText("settings-data-tools.combinedQty");
    },
    numeric: true,
    className: "font-medium",
    cell: (row) => formatQuantity(row.combinedQty, 3),
  },
  {
    id: "combinedRate",
    get header() {
      return settingsDataToolsText("settings-data-tools.combinedRate");
    },
    numeric: true,
    cell: (row) => formatNumber(row.combinedRate),
  },
  {
    id: "combinedValue",
    get header() {
      return settingsDataToolsText("settings-data-tools.combinedValue");
    },
    numeric: true,
    cell: (row) => formatNumber(row.combinedValue),
  },
];

/** The merge runs only once MERGE is typed. */
function ConfirmMerge({
  confirmText,
  setConfirmText,
  handleMerge,
  isMerging,
}: {
  confirmText: string;
  setConfirmText: Dispatch<SetStateAction<string>>;
  handleMerge: () => Promise<void>;
  isMerging: boolean;
}) {
  const { tNode, t } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <div className="space-y-2 border-t pt-3">
      <p className="text-sm text-muted-foreground">
        {tNode("settings-data-tools.thisActionCannotBe", { strong: <strong>MERGE</strong> })}
      </p>
      <div className="flex gap-2 items-center flex-wrap">
        <Input
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          placeholder={t("settings-data-tools.typeMerge")}
          className="max-w-[160px]"
          data-testid="input-merge-confirm"
        />
        <Button
          onClick={voidAsync(handleMerge)}
          disabled={confirmText !== "MERGE" || isMerging}
          data-testid="button-confirm-merge"
        >
          {isMerging && <Loader2 className="h-4 w-4 me-2 animate-spin" />}
          {t("settings-data-tools.confirmMerge")}
        </Button>
      </div>
    </div>
  );
}

/** What the merge would move, and its confirmation. */
function MergePreview({
  preview,
  confirmText,
  setConfirmText,
  handleMerge,
  isMerging,
}: {
  preview: MergePreviewResult;
  confirmText: string;
  setConfirmText: Dispatch<SetStateAction<string>>;
  handleMerge: () => Promise<void>;
  isMerging: boolean;
}) {
  const { tNode } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <div className="space-y-3">
      {preview.uomMismatch && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            {tNode("settings-data-tools.uomMismatchKeptItem", {
              uom: <strong>{preview.keptItem.uom}</strong>,
              uom2: <strong>{preview.duplicateItem.uom}</strong>,
            })}
          </AlertDescription>
        </Alert>
      )}
      {preview.warnings.map((w, i) => (
        <Alert key={i}>
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{w}</AlertDescription>
        </Alert>
      ))}

      <DataTable
        columns={MERGE_STOCK_ITEMS_CARD_COLUMNS}
        rows={preview.inventoryImpact}
        rowKey={(row) => row.locationId}
        rowProps={(row) => ({ "data-testid": `row-merge-impact-${row.locationId}` })}
      />

      <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
        <span>
          {tNode("settings-data-tools.totalValueBefore", {
            totalValueBefore: (
              <strong className="text-foreground tabular-nums">{formatNumber(preview.totalValueBefore)}</strong>
            ),
          })}
        </span>
        <span>
          {tNode("settings-data-tools.totalValueAfter", {
            totalValueAfter: (
              <strong className="text-foreground tabular-nums">{formatNumber(preview.totalValueAfter)}</strong>
            ),
          })}
        </span>
      </div>

      {!preview.uomMismatch && (
        <ConfirmMerge
          confirmText={confirmText}
          setConfirmText={setConfirmText}
          handleMerge={handleMerge}
          isMerging={isMerging}
        />
      )}
    </div>
  );
}

export function MergeStockItemsCard({ embedded: _embedded }: { embedded?: boolean } = {}) {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const [keptItem, setKeptItem] = useState<{ id: number; name: string } | null>(null);
  const [dupItem, setDupItem] = useState<{ id: number; name: string } | null>(null);
  const [preview, setPreview] = useState<MergePreviewResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [isMerging, setIsMerging] = useState(false);

  const { data: allStockItems = [] } = useQuery<{ id: number; name: string; code: string }[]>({
    queryKey: [API.stockItems.light.path, selectedCompany?.id],
    enabled: !!selectedCompany?.id,
    staleTime: 10 * 60 * 1000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  async function handlePreview() {
    if (!keptItem || !dupItem) return;
    setPreview(null);
    setPreviewError(null);
    setConfirmText("");
    setIsLoadingPreview(true);
    try {
      const res = await fetch(`/api/stock-items/${keptItem.id}/merge-preview?duplicateId=${dupItem.id}`, {
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || settingsDataToolsText("settings-data-tools.previewFailed"));
      setPreview(data);
    } catch (err) {
      setPreviewError(getErrorDetails(err).message);
    } finally {
      setIsLoadingPreview(false);
    }
  }

  async function handleMerge() {
    if (!keptItem || !dupItem || confirmText !== "MERGE") return;
    setIsMerging(true);
    try {
      await apiRequest("POST", `/api/stock-items/${keptItem.id}/merge`, {
        duplicateId: dupItem.id,
        confirm: "MERGE",
      });
      toast({
        title: t("settings-data-tools.mergeComplete"),
        description: t("settings-data-tools.hasBeenMergedInto", {
          name: String(dupItem.name),
          name2: String(keptItem.name),
        }),
      });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/location-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/stats/net-profit"] });
      setKeptItem(null);
      setDupItem(null);
      setPreview(null);
      setConfirmText("");
      setPreviewError(null);
    } catch (err) {
      toast({
        title: t("settings-data-tools.mergeFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setIsMerging(false);
    }
  }

  return (
    <Card className="col-span-1 md:col-span-2">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ArrowLeftRight className="h-4 w-4" />
          {t("settings-data-tools.mergeDuplicateStockItems")}
        </CardTitle>
        <CardDescription>{t("settings-data-tools.combineTwoStockItems")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>{t("settings-data-tools.itemToKeep")}</Label>
            <StockItemAutocomplete
              value={keptItem}
              onChange={(id, name) => {
                setKeptItem({ id, name });
                setPreview(null);
                setPreviewError(null);
                setConfirmText("");
              }}
              stockItems={allStockItems}
              placeholder={t("settings-data-tools.searchItemToKeep")}
              testId="merge-keep-item"
            />
          </div>
          <div className="space-y-2">
            <Label>{t("settings-data-tools.duplicateToMergeAway")}</Label>
            <StockItemAutocomplete
              value={dupItem}
              onChange={(id, name) => {
                setDupItem({ id, name });
                setPreview(null);
                setPreviewError(null);
                setConfirmText("");
              }}
              stockItems={allStockItems}
              placeholder={t("settings-data-tools.searchDuplicateItem")}
              testId="merge-dup-item"
            />
          </div>
        </div>

        <Button
          variant="outline"
          onClick={voidAsync(handlePreview)}
          disabled={!keptItem || !dupItem || isLoadingPreview}
          data-testid="button-merge-preview"
        >
          {isLoadingPreview ? <Loader2 className="h-4 w-4 me-2 animate-spin" /> : <Eye className="h-4 w-4 me-2" />}
          {t("settings-data-tools.previewMerge")}
        </Button>

        {previewError && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{previewError}</AlertDescription>
          </Alert>
        )}

        {preview && (
          <MergePreview
            preview={preview}
            confirmText={confirmText}
            setConfirmText={setConfirmText}
            handleMerge={handleMerge}
            isMerging={isMerging}
          />
        )}
      </CardContent>
    </Card>
  );
}

// ── Bulk Merge Stock Items Card ───────────────────────────────────────────────
