import { getErrorDetails } from "@shared/errorUtils";
/**
 * WhatsAppModal — extracted sub-component.
 *
 * Extracted from FactoryShippingContainers.tsx during the Phase 4 god-file split.
 */
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Separator } from "@/components/ui/separator";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { MessageCircle, Check } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import type { WaFileWithChecked, WhatsAppPreview } from "../types";
import { LIST_KEY } from "../utils";
import { WhatsAppModalFileList } from "./WhatsAppModalFileList";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { ShipmentSummary, PackageButtons, HowToSendSection } from "./WhatsAppModalParts";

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
    enabled: open && !!previewUrl,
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
  const loading = isLoading || !initialised;
  const ready = !loading && !!p;
  const form = useLinkedDialogForm({ message });

  return (
    <FormDialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-success-soft-foreground" />
          {t("factory-loading.whatsappPackagePreview")}
        </span>
      }
      onSubmit={handleMarkDone}
      cancel={{ hidden: true }}
      submit={{
        hidden: !ready,
        label: (
          <>
            <Check className="h-3.5 w-3.5 me-1" /> {t("factory-loading.iSentItMark")}
          </>
        ),
        testId: "button-mark-done-wa",
      }}
      extraActions={
        ready && (
          <PackageButtons
            isZipDownloading={isZipDownloading}
            onDownloadZip={voidAsync(handleDownloadZip)}
            onCopyMessage={handleCopyMessage}
            onOpenWhatsApp={handleOpenWhatsApp}
          />
        )
      }
      contentClassName="max-w-2xl max-h-[90vh] overflow-y-auto"
    >
      {isError && !preview ? (
        <ErrorState onAction={() => void refetch()} actionLabel={t("factory-loading.tryAgain")} className="py-12" />
      ) : loading ? (
        <LoadingState title={t("factory-loading.loadingPackageData")} className="py-12" />
      ) : (
        p && (
          <div className="space-y-4">
            <ShipmentSummary invoice={p} contact={preview?.whatsappContact} />

            <Separator />

            <WhatsAppModalFileList
              checkedCount={checkedCount}
              handleRefresh={handleRefresh}
              files={files}
              toggleFile={toggleFile}
            />

            <Separator />

            <FormTextareaField
              control={form.control}
              name="message"
              label={t("factory-loading.whatsappMessage")}
              onValueChange={setMessage}
              textareaProps={{ rows: 10, className: "text-sm font-mono" }}
              testId="textarea-wa-message"
            />

            <HowToSendSection />
          </div>
        )
      )}
    </FormDialog>
  );
}
