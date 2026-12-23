import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getErrorDetails } from "@shared/errorUtils";
import { downloadFromUrl } from "@/lib/exportFile";
import { useToast } from "@/hooks/use-toast";
import { AlertTriangle, CheckCircle2, Download, Loader2 } from "lucide-react";
import { useState } from "react";
import { SilentTransferValidationIssues } from "./SilentTransferValidationIssues";
import { useOpenOnRequest } from "./useOpenOnRequest";
import type {
  DataToolsLocation,
  SilentTransferErrorLine,
  SilentTransferItem,
  SilentTransferStep,
  SilentTransferWarnItem,
} from "./types";
import { voidAsync } from "@/lib/voidAsync";

export interface SilentTransferDialogProps {
  /** Bump to open the dialog at the setup step (chosen locations are kept). */
  openRequest: number;
  locations: DataToolsLocation[];
}

/** Silent stock transfer from an Excel file. Owns all of its own state. */
export function SilentTransferDialog({ openRequest, locations }: SilentTransferDialogProps) {
  const { open: silentTransferOpen, setOpen: setSilentTransferOpen, opening } = useOpenOnRequest(openRequest);
  const [silentSrcId, setSilentSrcId] = useState("");
  const [silentDstId, setSilentDstId] = useState("");
  const [silentFile, setSilentFile] = useState<File | null>(null);
  const [silentValidItems, setSilentValidItems] = useState<SilentTransferItem[]>([]);
  const [silentWarnItems, setSilentWarnItems] = useState<SilentTransferWarnItem[]>([]);
  const [silentErrorLines, setSilentErrorLines] = useState<SilentTransferErrorLine[]>([]);
  const [silentIncludeWarnings, setSilentIncludeWarnings] = useState(false);
  const [silentParseError, setSilentParseError] = useState("");
  const [silentStep, setSilentStep] = useState<SilentTransferStep>("setup");
  const [isSilentParsing, setIsSilentParsing] = useState(false);
  const [isSilentApplying, setIsSilentApplying] = useState(false);
  const [silentAppliedCount, setSilentAppliedCount] = useState(0);

  if (opening) {
    setSilentStep("setup");
    setSilentValidItems([]);
    setSilentWarnItems([]);
    setSilentErrorLines([]);
    setSilentParseError("");
    setSilentFile(null);
    setSilentAppliedCount(0);
  }

  const { toast } = useToast();
  const downloadTemplate = async () => {
    try {
      await downloadFromUrl("/api/inventory/silent-transfer/template", {
        fileName: "silent_transfer_template.xlsx",
      });
    } catch (error) {
      toast({
        title: "Template download failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <Dialog
      open={silentTransferOpen}
      onOpenChange={(open) => {
        if (!isSilentParsing && !isSilentApplying) setSilentTransferOpen(open);
      }}
    >
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Silent Stock Transfer</DialogTitle>
          <DialogDescription>
            Upload an Excel file to move stock between locations without creating a daybook entry.
          </DialogDescription>
        </DialogHeader>

        {silentStep === "setup" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="silent-source">Source Location</Label>
                <Select value={silentSrcId} onValueChange={setSilentSrcId}>
                  <SelectTrigger id="silent-source" data-testid="select-silent-source">
                    <SelectValue placeholder="From location..." />
                  </SelectTrigger>
                  <SelectContent>
                    {locations.map((location) => (
                      <SelectItem key={location.id} value={String(location.id)}>
                        {location.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="silent-destination">Destination Location</Label>
                <Select value={silentDstId} onValueChange={setSilentDstId}>
                  <SelectTrigger id="silent-destination" data-testid="select-silent-destination">
                    <SelectValue placeholder="To location..." />
                  </SelectTrigger>
                  <SelectContent>
                    {locations
                      .filter((location) => String(location.id) !== silentSrcId)
                      .map((location) => (
                        <SelectItem key={location.id} value={String(location.id)}>
                          {location.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="silent-transfer-file">Excel File</Label>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={voidAsync(downloadTemplate)}
                  data-testid="button-silent-transfer-template"
                >
                  <Download className="h-4 w-4 me-1" />
                  Download Template
                </Button>
              </div>
              <Input
                id="silent-transfer-file"
                type="file"
                accept=".xlsx,.xls"
                onChange={(event) => setSilentFile(event.target.files?.[0] ?? null)}
                data-testid="input-silent-transfer-file"
              />
              {silentFile && <p className="text-sm text-muted-foreground">Selected: {silentFile.name}</p>}
            </div>

            <p className="text-xs text-muted-foreground">
              Template columns: <strong>Barcode</strong> (item code), <strong>Quantity</strong> — duplicate barcodes are
              detected automatically.
            </p>

            {silentParseError && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>{silentParseError}</AlertDescription>
              </Alert>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={() => setSilentTransferOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={voidAsync(async () => {
                  if (!silentSrcId || !silentDstId || !silentFile) return;
                  setIsSilentParsing(true);
                  setSilentParseError("");
                  try {
                    const formData = new FormData();
                    formData.append("file", silentFile);
                    formData.append("sourceLocationId", silentSrcId);
                    formData.append("destinationLocationId", silentDstId);
                    const res = await fetch("/api/inventory/silent-transfer/parse", {
                      method: "POST",
                      body: formData,
                      credentials: "include",
                    });
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.message);
                    setSilentValidItems(data.validItems || []);
                    setSilentWarnItems(data.warnItems || []);
                    setSilentErrorLines(data.errorLines || []);
                    setSilentIncludeWarnings(false);
                    setSilentStep("validation");
                  } catch (error) {
                    setSilentParseError(getErrorDetails(error).message);
                  } finally {
                    setIsSilentParsing(false);
                  }
                })}
                disabled={!silentSrcId || !silentDstId || !silentFile || isSilentParsing}
                data-testid="button-silent-transfer-parse"
              >
                {isSilentParsing ? (
                  <>
                    <Loader2 className="h-4 w-4 me-2 animate-spin" />
                    Validating...
                  </>
                ) : (
                  "Validate File"
                )}
              </Button>
            </DialogFooter>
          </div>
        )}

        {silentStep === "validation" &&
          (() => {
            const applyItems = silentIncludeWarnings ? [...silentValidItems, ...silentWarnItems] : silentValidItems;
            return (
              <SilentTransferValidationIssues
                silentValidItems={silentValidItems}
                silentWarnItems={silentWarnItems}
                silentErrorLines={silentErrorLines}
                silentIncludeWarnings={silentIncludeWarnings}
                setSilentIncludeWarnings={setSilentIncludeWarnings}
                setSilentStep={setSilentStep}
                isSilentApplying={isSilentApplying}
                applyItems={applyItems}
                setIsSilentApplying={setIsSilentApplying}
                silentSrcId={silentSrcId}
                silentDstId={silentDstId}
                setSilentAppliedCount={setSilentAppliedCount}
                setSilentParseError={setSilentParseError}
              />
            );
          })()}

        {silentStep === "done" && (
          <div className="flex flex-col items-center gap-4 py-6">
            <CheckCircle2 className="h-12 w-12 text-success-soft-foreground" />
            <div className="text-center">
              <p className="font-semibold text-lg">Transfer Complete</p>
              <p className="text-sm text-muted-foreground">
                {silentAppliedCount} item{silentAppliedCount !== 1 ? "s" : ""} moved silently. No daybook entry was
                created.
              </p>
            </div>
            <Button
              onClick={() => {
                setSilentTransferOpen(false);
                setSilentStep("setup");
                setSilentSrcId("");
                setSilentDstId("");
                setSilentFile(null);
                setSilentValidItems([]);
                setSilentWarnItems([]);
                setSilentErrorLines([]);
                setSilentParseError("");
                setSilentAppliedCount(0);
              }}
              data-testid="button-silent-transfer-close"
            >
              Close
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
