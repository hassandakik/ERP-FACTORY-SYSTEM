// Extracted from ./FactoryBaleRelabeling.tsx
import { CheckCircle, Printer, ChevronDown, ChevronUp, Tag, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { downloadCsv } from "./utils";
import { LabelPreviewCard } from "./components/LabelPreviewCard";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { exportFileName } from "@/lib/exportFile";
import type { ApplyItem } from "@/pages/factory/factorybalerelabeling/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { voidAsync } from "@/lib/voidAsync";

export function FactoryBaleRelabelingToolbar({
  applyResult,
  printFormatLabel,
  handlePrint,
  setShowLabelPreview,
  showLabelPreview,
  printFormats,
  designColor,
}: {
  applyResult: { sessionId: number; items: ApplyItem[] };
  printFormatLabel: string;
  handlePrint: () => Promise<void>;
  setShowLabelPreview: Dispatch<SetStateAction<boolean>>;
  showLabelPreview: boolean;
  printFormats: Set<"A4" | "A5" | "STICKER">;
  designColor: string;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-md border border-success-soft-border bg-success-soft p-4 text-sm text-success-soft-foreground sm:items-center">
        <CheckCircle className="mt-0.5 h-5 w-5 shrink-0 sm:mt-0" />
        <span className="font-medium">{applyResult.items.length} bales successfully relabeled.</span>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-4 pb-3">
            <p className="text-xs text-muted-foreground">Bales Relabeled</p>
            <p className="text-2xl font-bold">{applyResult.items.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-3">
            <p className="text-xs text-muted-foreground">Format</p>
            <p className="break-all text-2xl font-bold">{printFormatLabel}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-3">
            <p className="text-xs text-muted-foreground">Session ID</p>
            <p className="text-2xl font-bold">#{applyResult.sessionId}</p>
          </CardContent>
        </Card>
      </div>

      {/* Action buttons */}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button onClick={voidAsync(handlePrint)} className="w-full sm:w-auto" data-testid="button-print-labels">
          <Printer className="h-4 w-4 me-2" /> Print Labels ({printFormatLabel})
        </Button>
        <ExportButton
          kind="csv"
          label="Export CSV (Result)"
          onClick={() => downloadCsv(applyResult.items, exportFileName(`relabeling ${applyResult.sessionId}`, "csv"))}
          className="w-full sm:w-auto"
          data-testid="button-export-csv"
        />
      </div>

      {/* ── Label Preview ── */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <CardTitle className="text-base flex items-center gap-2">
              <Eye className="h-4 w-4" />
              Label Preview
              <Badge variant="secondary" className="text-xs font-normal">
                {printFormatLabel}
              </Badge>
            </CardTitle>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowLabelPreview((v) => !v)}
              data-testid="button-toggle-preview"
            >
              {showLabelPreview ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              {showLabelPreview ? "Hide" : "Show"}
            </Button>
          </div>
        </CardHeader>
        {showLabelPreview && (
          <CardContent className="space-y-4">
            {Array.from(printFormats).map((fmt) => (
              <div key={fmt}>
                {printFormats.size > 1 && (
                  <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wide">
                    {fmt === "A4" ? "A4 (Full Page)" : fmt === "A5" ? "A5 (Half Page)" : 'Sticker (3"×2")'}
                  </p>
                )}
                <div className="flex max-w-full gap-4 overflow-x-auto pb-2 overscroll-x-contain">
                  {applyResult.items.slice(0, 4).map((item, i) => (
                    <LabelPreviewCard key={i} item={item} designColor={designColor} printFormat={fmt} />
                  ))}
                </div>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              Showing up to 4 per format — {applyResult.items.length} total bales will print. Click{" "}
              <strong>Print Labels</strong> above to print all.
            </p>
          </CardContent>
        )}
      </Card>

      {/* Mapping table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Tag className="h-4 w-4" />
            Old → New Reference Mapping
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-80 overflow-auto">
            <Table mobileLayout="cards">
              <TableHeader className="sticky top-0 z-30 bg-background">
                <TableRow>
                  <TableHead>Old Reference</TableHead>
                  <TableHead>New Reference</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Weight (kg)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {applyResult.items.map((item, i) => (
                  <TableRow key={i} data-testid={`row-result-${i}`}>
                    <TableCell className="font-mono text-sm text-muted-foreground line-through">
                      {item.oldRef}
                    </TableCell>
                    <TableCell className="font-mono text-sm font-medium">{item.newRef}</TableCell>
                    <TableCell className="text-sm">{item.productName}</TableCell>
                    <TableCell className="text-sm">{parseFloat(item.weightKg).toFixed(1)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
