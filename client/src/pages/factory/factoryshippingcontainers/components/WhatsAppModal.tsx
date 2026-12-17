import { getErrorDetails } from "@shared/errorUtils";
/**
 * WhatsAppModal — extracted sub-component.
 *
 * Extracted from FactoryShippingContainers.tsx during the Phase 4 god-file split.
 */
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MessageCircle, Copy, ExternalLink, Check } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import type { WaFileWithChecked, WhatsAppPreview } from "../types";
import { LIST_KEY } from "../utils";
import { WhatsAppModalFileList } from "./WhatsAppModalFileList";
import { voidAsync } from "@/lib/voidAsync";

const MESSAGE_TEXTAREA = { "aria-label": "WhatsApp Message", "data-testid": "textarea-wa-message" } as const;

export function WhatsAppModal({
  open,
  rowId,
  onClose,
  onMarkDone,
}: {
  open: boolean;
  rowId: number | null;
  onClose: () => void;
  onMarkDone: (id: number, markWaSent: boolean) => void;
}) {
  const { toast } = useToast();
  const [files, setFiles] = useState<WaFileWithChecked[]>([]);
  const [message, setMessage] = useState("");
  const [initialised, setInitialised] = useState(false);
  const [isZipDownloading, setIsZipDownloading] = useState(false);

  const previewUrl = rowId ? `${LIST_KEY}/${rowId}/whatsapp-preview` : null;
  const {
    data: preview,
    isLoading,
    isError,
    refetch,
  } = useQuery<WhatsAppPreview>({
    queryKey: [previewUrl],
    enabled: open && !!rowId && !!previewUrl,
  });

  // Initialise file list and message when preview data arrives
  useEffect(() => {
    if (!open || !preview) return;
    const fl: WaFileWithChecked[] = preview.files.map((f) => ({ ...f, checked: f.available }));
    setFiles(fl);
    setMessage(preview.defaultMessage);
    setInitialised(true);
  }, [open, preview]);

  // Reset when modal closes
  useEffect(() => {
    if (!open) {
      setFiles([]);
      setMessage("");
      setInitialised(false);
    }
  }, [open]);

  function toggleFile(id: string) {
    setFiles((prev) => {
      const next = prev.map((f) => (f.id === id ? { ...f, checked: !f.checked } : f));
      // Rebuild message body only if we have a preview base
      if (preview) {
        const checkedNames = next
          .filter((f) => f.checked)
          .map((f) => `- ${f.name}`)
          .join("\n");
        const base = preview.defaultMessage;
        const docBlock = checkedNames || "- (none selected)";
        // Replace the "Documents attached:" block
        setMessage(
          base.replace(/Documents attached:\n[\s\S]*?\n\nThank you\./, `Documents attached:\n${docBlock}\n\nThank you.`)
        );
      }
      return next;
    });
  }

  function handleRefresh() {
    void refetch().then(() => toast({ title: "File list refreshed" }));
  }

  function handleCopyMessage() {
    void navigator.clipboard.writeText(message).then(() => toast({ title: "Message copied to clipboard" }));
  }

  async function handleDownloadZip() {
    const selected = files
      .filter((f) => f.checked && f.available)
      .map((f) => f.id)
      .join(",");
    if (!selected) {
      toast({ title: "No files selected", variant: "destructive" });
      return;
    }
    setIsZipDownloading(true);
    try {
      const url = `${LIST_KEY}/${rowId}/zip-package?fileIds=${encodeURIComponent(selected)}`;
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Download failed" }));
        throw new Error(err.message || "Download failed");
      }
      const blob = await res.blob();
      if (blob.size === 0) {
        throw new Error("The ZIP package was empty. Refresh the file list and try again.");
      }
      const disposition = res.headers.get("Content-Disposition") || "";
      const nameMatch = disposition.match(/filename="([^"]+)"/);
      const filename = nameMatch ? nameMatch[1] : exportFileName("shipping package", "zip");
      downloadBlob(blob, filename);
    } catch (err) {
      toast({ title: "Export failed", description: getErrorDetails(err).message, variant: "destructive" });
    } finally {
      setIsZipDownloading(false);
    }
  }

  function handleOpenWhatsApp() {
    const phone = (preview?.whatsappContact || "").replace(/\D/g, "");
    const url = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : "https://web.whatsapp.com";
    window.open(url, "_blank");
    toast({ title: "WhatsApp opened", description: "Attach the downloaded files, paste the message, then send." });
  }

  function handleMarkDone() {
    if (!rowId) return;
    onMarkDone(rowId, true);
    onClose();
  }

  const checkedCount = files.filter((f) => f.checked).length;
  const p = preview?.row;

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-success-soft-foreground" />
            WhatsApp Package Preview
          </DialogTitle>
        </DialogHeader>

        {isError && !preview ? (
          <ErrorState onAction={() => void refetch()} actionLabel="Try again" className="py-12" />
        ) : isLoading || !initialised ? (
          <LoadingState title="Loading package data…" className="py-12" />
        ) : (
          p && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm rounded-md border bg-muted/30 p-3">
                <div>
                  <span className="text-xs text-muted-foreground">Client</span>
                  <p className="font-medium">{p.clientName || "—"}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Invoice</span>
                  <p className="font-mono font-medium">{p.invoiceNumber || "—"}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Container</span>
                  <p className="font-mono">{p.containerNumber || "—"}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Destination</span>
                  <p>{p.destination || "—"}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Shipping Company</span>
                  <p>{p.shippingCompany || "—"}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">WhatsApp Contact</span>
                  <p>
                    {preview?.whatsappContact || <span className="text-muted-foreground italic text-xs">Not set</span>}
                  </p>
                </div>
              </div>

              <Separator />

              <WhatsAppModalFileList
                checkedCount={checkedCount}
                handleRefresh={handleRefresh}
                files={files}
                toggleFile={toggleFile}
              />

              <Separator />

              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">WhatsApp Message</p>
                <Textarea
                  rows={10}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="text-sm font-mono"
                  {...MESSAGE_TEXTAREA}
                />
              </div>

              <div className="rounded-md border border-blue-200 bg-blue-50 dark:bg-blue-950/20 dark:border-blue-800 p-3 text-xs text-blue-800 dark:text-blue-300">
                <p className="font-semibold mb-1">How to send:</p>
                <ol className="list-decimal list-inside space-y-0.5">
                  <li>Download the ZIP package below.</li>
                  <li>Click "Open WhatsApp" — the message will pre-fill if a contact is set.</li>
                  <li>Attach the downloaded files manually in WhatsApp.</li>
                  <li>Review the message, then click Send.</li>
                  <li>Come back here and click "I Sent It — Mark as Done".</li>
                </ol>
              </div>

              <div className="flex flex-wrap gap-2">
                <ExportButton
                  variant="default"
                  label={isZipDownloading ? "Building ZIP…" : "Download ZIP Package"}
                  onClick={voidAsync(handleDownloadZip)}
                  disabled={isZipDownloading}
                  data-testid="button-download-zip"
                />
                <Button variant="outline" onClick={handleCopyMessage} data-testid="button-copy-message">
                  <Copy className="h-3.5 w-3.5 me-1" /> Copy Message
                </Button>
                <Button variant="outline" onClick={handleOpenWhatsApp} data-testid="button-open-whatsapp">
                  <ExternalLink className="h-3.5 w-3.5 me-1" /> Open WhatsApp
                </Button>
                <Button className="ms-auto" onClick={handleMarkDone} data-testid="button-mark-done-wa">
                  <Check className="h-3.5 w-3.5 me-1" /> I Sent It — Mark as Done
                </Button>
              </div>
            </div>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── Shipping Availability Table ───────────────────────────────────────────────
