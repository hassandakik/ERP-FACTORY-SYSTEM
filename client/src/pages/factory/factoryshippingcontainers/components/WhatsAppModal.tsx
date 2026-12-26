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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

const MESSAGE_TEXTAREA = {
  get "aria-label"() {
    return factoryLoadingText("factory-loading.whatsappMessage");
  },
  "data-testid": "textarea-wa-message",
} as const;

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
  const { t } = useModuleTranslation(factoryLoadingCatalog);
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
    void refetch().then(() => toast({ title: t("factory-loading.fileListRefreshed") }));
  }

  function handleCopyMessage() {
    void navigator.clipboard
      .writeText(message)
      .then(() => toast({ title: t("factory-loading.messageCopiedToClipboard") }));
  }

  async function handleDownloadZip() {
    const selected = files
      .filter((f) => f.checked && f.available)
      .map((f) => f.id)
      .join(",");
    if (!selected) {
      toast({ title: t("factory-loading.noFilesSelected"), variant: "destructive" });
      return;
    }
    setIsZipDownloading(true);
    try {
      const url = `${LIST_KEY}/${rowId}/zip-package?fileIds=${encodeURIComponent(selected)}`;
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: t("factory-loading.downloadFailed") }));
        throw new Error(err.message || t("factory-loading.downloadFailed"));
      }
      const blob = await res.blob();
      if (blob.size === 0) {
        throw new Error(t("factory-loading.theZipPackageWas"));
      }
      const disposition = res.headers.get("Content-Disposition") || "";
      const nameMatch = disposition.match(/filename="([^"]+)"/);
      const filename = nameMatch ? nameMatch[1] : exportFileName("shipping package", "zip");
      downloadBlob(blob, filename);
    } catch (err) {
      toast({
        title: t("factory-loading.exportFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setIsZipDownloading(false);
    }
  }

  function handleOpenWhatsApp() {
    const phone = (preview?.whatsappContact || "").replace(/\D/g, "");
    const url = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : "https://web.whatsapp.com";
    window.open(url, "_blank");
    toast({ title: t("factory-loading.whatsappOpened"), description: t("factory-loading.attachTheDownloadedFiles") });
  }

  function handleMarkDone() {
    if (!rowId) return;
    onMarkDone(rowId, true);
    onClose();
  }

  const checkedCount = files.filter((f) => f.checked).length;
  const p = preview?.row;

  const renderClient = (invoice: NonNullable<typeof p>) => (
    <div className="grid grid-cols-2 gap-3 text-sm rounded-md border bg-muted/30 p-3">
      <div>
        <span className="text-xs text-muted-foreground">{t("factory-loading.client")}</span>
        <p className="font-medium">{invoice.clientName || "—"}</p>
      </div>
      <div>
        <span className="text-xs text-muted-foreground">{t("factory-loading.invoice3")}</span>
        <p className="font-mono font-medium">{invoice.invoiceNumber || "—"}</p>
      </div>
      <div>
        <span className="text-xs text-muted-foreground">{t("factory-loading.container2")}</span>
        <p className="font-mono">{invoice.containerNumber || "—"}</p>
      </div>
      <div>
        <span className="text-xs text-muted-foreground">{t("factory-loading.destination")}</span>
        <p>{invoice.destination || "—"}</p>
      </div>
      <div>
        <span className="text-xs text-muted-foreground">{t("factory-loading.shippingCompany")}</span>
        <p>{invoice.shippingCompany || "—"}</p>
      </div>
      <div>
        <span className="text-xs text-muted-foreground">{t("factory-loading.whatsappContact")}</span>
        <p>
          {preview?.whatsappContact || (
            <span className="text-muted-foreground italic text-xs">{t("factory-loading.notSet")}</span>
          )}
        </p>
      </div>
    </div>
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <WhatsappPackagePreviewDialogHeader />
        {isError && !preview ? (
          <ErrorState onAction={() => void refetch()} actionLabel={t("factory-loading.tryAgain")} className="py-12" />
        ) : isLoading || !initialised ? (
          <LoadingState title={t("factory-loading.loadingPackageData")} className="py-12" />
        ) : (
          p && (
            <div className="space-y-4">
              {renderClient(p)}

              <Separator />

              <WhatsAppModalFileList
                checkedCount={checkedCount}
                handleRefresh={handleRefresh}
                files={files}
                toggleFile={toggleFile}
              />

              <Separator />

              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  {t("factory-loading.whatsappMessage")}
                </p>
                <Textarea
                  rows={10}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="text-sm font-mono"
                  {...MESSAGE_TEXTAREA}
                />
              </div>

              <HowToSendSection />

              <div className="flex flex-wrap gap-2">
                <ExportButton
                  variant="default"
                  label={isZipDownloading ? t("factory-loading.buildingZip") : t("factory-loading.downloadZipPackage")}
                  onClick={voidAsync(handleDownloadZip)}
                  disabled={isZipDownloading}
                  data-testid="button-download-zip"
                />
                <Button variant="outline" onClick={handleCopyMessage} data-testid="button-copy-message">
                  <Copy className="h-3.5 w-3.5 me-1" /> {t("factory-loading.copyMessage")}
                </Button>
                <Button variant="outline" onClick={handleOpenWhatsApp} data-testid="button-open-whatsapp">
                  <ExternalLink className="h-3.5 w-3.5 me-1" /> {t("factory-loading.openWhatsapp")}
                </Button>
                <Button className="ms-auto" onClick={handleMarkDone} data-testid="button-mark-done-wa">
                  <Check className="h-3.5 w-3.5 me-1" /> {t("factory-loading.iSentItMark")}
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

function HowToSendSection() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="rounded-md border border-blue-200 bg-blue-50 dark:bg-blue-950/20 dark:border-blue-800 p-3 text-xs text-blue-800 dark:text-blue-300">
      <p className="font-semibold mb-1">{t("factory-loading.howToSend")}</p>
      <ol className="list-decimal list-inside space-y-0.5">
        <li>{t("factory-loading.downloadTheZipPackage")}</li>
        <li>{t("factory-loading.clickOpenWhatsappThe")}</li>
        <li>{t("factory-loading.attachTheDownloadedFiles2")}</li>
        <li>{t("factory-loading.reviewTheMessageThen")}</li>
        <li>{t("factory-loading.comeBackHereAnd")}</li>
      </ol>
    </div>
  );
}

function WhatsappPackagePreviewDialogHeader() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <MessageCircle className="h-4 w-4 text-success-soft-foreground" />
        {t("factory-loading.whatsappPackagePreview")}
      </DialogTitle>
    </DialogHeader>
  );
}
