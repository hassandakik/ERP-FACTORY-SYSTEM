// Extracted from ./PropertiesContainerTrading.tsx
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FileSpreadsheet } from "lucide-react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { usePropertiesContainerTradingState } from "./usePropertiesContainerTradingState";

export const currency = (value: number | string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value));

export function PropertiesContainerTradingSection1({
  setFile,
  setPreview,
  setResult,
  externalSupplierId,
  setExternalSupplierId,
  setup,
  sourceId,
  importDate,
  setImportDate,
  previewMutation,
  file,
  preview,
  selections,
  saveSelection,
  enabledPairs,
  importMutation,
}: {
  setFile: Dispatch<SetStateAction<File | null>>;
  setPreview: ReturnType<typeof usePropertiesContainerTradingState>["setPreview"];
  setResult: ReturnType<typeof usePropertiesContainerTradingState>["setResult"];
  externalSupplierId: string;
  setExternalSupplierId: Dispatch<SetStateAction<string>>;
  setup: NonNullable<ReturnType<typeof usePropertiesContainerTradingState>["setup"]>;
  sourceId: number;
  importDate: string;
  setImportDate: Dispatch<SetStateAction<string>>;
  previewMutation: ReturnType<typeof usePropertiesContainerTradingState>["previewMutation"];
  file: File | null;
  preview: ReturnType<typeof usePropertiesContainerTradingState>["preview"];
  selections: ReturnType<typeof usePropertiesContainerTradingState>["selections"];
  saveSelection: ReturnType<typeof usePropertiesContainerTradingState>["saveSelection"];
  enabledPairs: ReturnType<typeof usePropertiesContainerTradingState>["enabledPairs"];
  importMutation: ReturnType<typeof usePropertiesContainerTradingState>["importMutation"];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileSpreadsheet className="h-5 w-5" /> Import supplier Excel
        </CardTitle>
        <CardDescription>
          Every physical container must be assigned to one active destination before confirming the entire workbook
          atomically.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="ic-excel">Original supplier workbook</Label>
            <Input
              id="ic-excel"
              type="file"
              accept=".xlsx"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setPreview(null);
                setResult(null);
              }}
              data-testid="input-ic-excel"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ic-supplier">Original external supplier</Label>
            <select
              id="ic-supplier"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={externalSupplierId}
              onChange={(e) => setExternalSupplierId(e.target.value)}
            >
              <option value="">Choose supplier (e.g., Eurogulf)</option>
              {setup.suppliers
                .filter((s) => s.companyId === sourceId)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.legalName}
                  </option>
                ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ic-date">Import / posting date</Label>
            <Input id="ic-date" type="date" value={importDate} onChange={(e) => setImportDate(e.target.value)} />
          </div>
        </div>
        <Button
          variant="outline"
          onClick={() => previewMutation.mutate()}
          disabled={!file || previewMutation.isPending}
          data-testid="button-ic-preview"
        >
          {previewMutation.isPending ? "Parsing…" : "Preview all containers"}
        </Button>
        {preview && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {preview.containers.length} container(s), {preview.rowCount} Excel rows. Charges are excluded from the
              intercompany price unless you confirm them with evidence.
            </p>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Container / PO lines</TableHead>
                    <TableHead>Goods value</TableHead>
                    <TableHead>Sheet charges</TableHead>
                    <TableHead>Destination</TableHead>
                    <TableHead>Confirmed charges</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.containers.map((item) => {
                    const choice = selections[item.containerNumber];
                    return (
                      <TableRow key={item.containerNumber}>
                        <TableCell className="min-w-48">
                          <span className="font-medium">{item.containerNumber}</span>
                          <p className="text-xs text-muted-foreground">
                            {item.itemsCount} line(s) / {item.posCount} original PO(s)
                          </p>
                        </TableCell>
                        <TableCell>{currency(item.itemsTotal)}</TableCell>
                        <TableCell>{currency(item.chargesTotal)}</TableCell>
                        <TableCell className="min-w-48">
                          <select
                            aria-label={"Destination for " + item.containerNumber}
                            className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
                            value={choice?.relationshipId ?? ""}
                            onChange={(e) => saveSelection(item.containerNumber, "relationshipId", e.target.value)}
                          >
                            <option value="">Choose destination</option>
                            {enabledPairs.map((p) => (
                              <option key={p.id} value={p.id}>
                                {setup.destinations.find((c) => c.id === p.destinationCompanyId)?.name ??
                                  p.destinationCompanyId}
                              </option>
                            ))}
                          </select>
                        </TableCell>
                        <TableCell className="min-w-52">
                          <div className="flex items-center gap-2">
                            <Checkbox
                              id={"charge-" + item.containerNumber}
                              checked={choice?.chargesConfirmed ?? false}
                              onCheckedChange={(v) =>
                                saveSelection(item.containerNumber, "chargesConfirmed", v === true)
                              }
                            />
                            <Label htmlFor={"charge-" + item.containerNumber}>Confirmed, include in landed cost</Label>
                          </div>
                          {choice?.chargesConfirmed && item.chargesTotal !== 0 && (
                            <Input
                              className="mt-2"
                              placeholder="Supplier invoice / freight document reference"
                              value={choice.chargeEvidenceReference}
                              onChange={(e) =>
                                saveSelection(item.containerNumber, "chargeEvidenceReference", e.target.value)
                              }
                            />
                          )}
                          <p className="mt-1 text-xs text-muted-foreground">
                            Linked price:{" "}
                            {currency(item.itemsTotal + (choice?.chargesConfirmed ? item.chargesTotal : 0))}
                          </p>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <p className="text-xs text-muted-foreground">
              Phase 2 supports USD-base purchases only. Before confirmation, ensure that product codes and units of
              measure exist in both companies. Existing offloading workflows are blocked for linked containers until the
              Phase 5 inventory workflow is available.
            </p>
            <Button
              onClick={() => importMutation.mutate()}
              disabled={
                importMutation.isPending ||
                !externalSupplierId ||
                preview.containers.some((c) => !selections[c.containerNumber]?.relationshipId)
              }
              data-testid="button-ic-import"
            >
              {importMutation.isPending ? "Posting linked POs…" : "Confirm entire workbook import"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
