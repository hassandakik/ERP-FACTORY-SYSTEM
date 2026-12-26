// Extracted from ./LabelBannersSettings.tsx: the card of one banner color (rename, recolor, upload, revert, delete).
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Upload, Download, RotateCcw, CheckCircle, Pencil, Trash2 } from "lucide-react";
import { useState, type RefObject } from "react";
import { useToast } from "@/hooks/use-toast";
import { downloadBlob } from "@/lib/downloadBlob";
import { confirmAction } from "@/components/ConfirmHost";
import { getLabelBannerImageUrl } from "@/lib/labelHtmlHelpers";
import { LabelBrandingPreview } from "./LabelBrandingPreview";
import { fetchLabelBannerImage } from "@/lib/labelBannerDownload";
import { voidAsync } from "@/lib/voidAsync";
import { type BannerState, type BannerColor, BannerEditActions } from "./BannerEditActions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

function BannerViewActions({ c, state }: { c: BannerColor; state: Pick<BannerState, "startEdit" | "deleteMutation"> }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { startEdit, deleteMutation } = state;
  return (
    <>
      <Button
        aria-label={t("factory-stock.edit2")}
        size="icon"
        variant="ghost"
        className="h-7 w-7"
        onClick={() => startEdit(c)}
        data-testid={`button-edit-${c.slug}`}
      >
        <Pencil className="h-3.5 w-3.5" />
      </Button>
      {!c.isDefault && (
        <Button
          aria-label={t("factory-stock.delete")}
          size="icon"
          variant="ghost"
          className="h-7 w-7 text-destructive"
          onClick={voidAsync(async () => {
            const confirmed = await confirmAction({
              title: t("factory-stock.deleteThisLabelBanner"),
              confirmText: t("factory-stock.delete"),
              tone: "destructive",
            });
            if (confirmed) deleteMutation.mutate(c.slug);
          })}
          disabled={deleteMutation.isPending}
          data-testid={`button-delete-${c.slug}`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      )}
    </>
  );
}

function BannerCardHeader({ c, isEditing, state }: { c: BannerColor; isEditing: boolean; state: BannerState }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { editLabel, setEditLabel, editColorHex, setEditColorHex } = state;
  return (
    <CardHeader className="pb-2">
      <div className="flex items-center gap-2 flex-wrap justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="inline-block h-3 w-3 rounded-full shrink-0 border border-border"
            style={{ background: c.colorHex }}
          />
          {isEditing ? (
            <Input
              aria-label={t("factory-stock.colorName")}
              value={editLabel}
              onChange={(e) => setEditLabel(e.target.value)}
              className="h-7 text-sm font-semibold"
              data-testid={`input-edit-label-${c.slug}`}
            />
          ) : (
            <CardTitle className="text-sm truncate">{c.label}</CardTitle>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {c.hasCustom && !isEditing && (
            <span className="text-xs px-1.5 py-0.5 rounded-full bg-success-soft text-success-soft-foreground font-medium flex items-center gap-1">
              <CheckCircle className="h-3 w-3" />
              {t("factory-stock.custom")}
            </span>
          )}
          {isEditing ? <BannerEditActions c={c} state={state} /> : <BannerViewActions c={c} state={state} />}
        </div>
      </div>
      {isEditing ? (
        <div className="flex items-center gap-2 mt-1">
          <Label className="text-xs text-muted-foreground shrink-0">{t("factory-stock.color")}</Label>
          <input
            aria-label={t("factory-stock.color")}
            type="color"
            value={editColorHex}
            onChange={(e) => setEditColorHex(e.target.value)}
            className="h-7 w-12 rounded-sm cursor-pointer border border-border bg-transparent p-0.5"
            data-testid={`input-edit-hex-${c.slug}`}
          />
          <span className="text-xs text-muted-foreground font-mono">{editColorHex}</span>
        </div>
      ) : (
        <CardDescription className="text-xs">
          {c.isDefault ? t("factory-stock.builtInColor") : t("factory-stock.customColor")} ·{" "}
          <span className="font-mono">{c.slug}</span>
        </CardDescription>
      )}
    </CardHeader>
  );
}

function BannerPreview({ c, busy }: { c: BannerColor; busy: boolean }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const ts = c.lastModified ?? 0;
  return (
    <div className="relative rounded-md overflow-hidden border bg-muted h-20 flex items-center justify-center">
      {c.hasCustom ? (
        <img
          key={ts}
          src={getLabelBannerImageUrl(c.slug, c.lastModified)}
          alt={t("factory-stock.banner", { label: String(c.label) })}
          className="w-full h-full object-cover"
          loading="lazy"
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = "none";
          }}
          data-testid={`img-banner-preview-${c.slug}`}
        />
      ) : (
        <span className="text-xs text-muted-foreground">{t("factory-stock.noImageUploaded")}</span>
      )}
      {busy && (
        <div className="absolute inset-0 bg-background/60 flex items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      )}
    </div>
  );
}

function BannerDownloadButton({ c, disabled }: { c: BannerColor; disabled: boolean }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { toast } = useToast();
  const [downloading, setDownloading] = useState(false);

  async function handleDownload() {
    setDownloading(true);
    try {
      const { blob, filename } = await fetchLabelBannerImage(c.slug, c.lastModified);
      downloadBlob(blob, filename);
    } catch (error) {
      toast({
        title: t("factory-stock.bannerDownloadFailed"),
        description: error instanceof Error ? error.message : t("factory-stock.pleaseTryAgain"),
        variant: "destructive",
      });
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={disabled || downloading || !c.hasCustom}
      onClick={voidAsync(handleDownload)}
      data-testid={`button-download-banner-${c.slug}`}
    >
      {downloading ? (
        <Loader2 className="h-3.5 w-3.5 me-1.5 animate-spin" />
      ) : (
        <Download className="h-3.5 w-3.5 me-1.5" />
      )}
      {downloading ? t("factory-stock.downloading") : t("factory-stock.download")}
    </Button>
  );
}

function BannerUploadControls({
  c,
  isUploading,
  isReverting,
  isBusy,
  state,
}: {
  c: BannerColor;
  isUploading: boolean;
  isReverting: boolean;
  isBusy: boolean;
  state: Pick<BannerState, "fileInputRefs" | "uploadMutation" | "revertMutation">;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { fileInputRefs, uploadMutation, revertMutation } = state;
  return (
    <div className="flex gap-2 flex-wrap">
      <input
        aria-label={t("factory-stock.bannerFile", { label: String(c.label) })}
        ref={(el) => {
          fileInputRefs.current[c.slug] = el;
        }}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) uploadMutation.mutate({ slug: c.slug, file });
          e.target.value = "";
        }}
        data-testid={`input-banner-file-${c.slug}`}
      />
      <UploadingButton isBusy={isBusy} fileInputRefs={fileInputRefs} c={c} isUploading={isUploading} />
      <BannerDownloadButton c={c} disabled={isBusy} />
      {c.hasCustom && (
        <Button
          size="sm"
          variant="ghost"
          disabled={isBusy}
          onClick={voidAsync(async () => {
            if (
              await confirmAction({
                title: t("factory-stock.removeUploadedBannerImage"),
                confirmText: t("factory-stock.removeImage"),
                tone: "destructive",
              })
            ) {
              revertMutation.mutate(c.slug);
            }
          })}
          data-testid={`button-revert-banner-${c.slug}`}
        >
          {isReverting ? (
            <Loader2 className="h-3.5 w-3.5 me-1.5 animate-spin" />
          ) : (
            <RotateCcw className="h-3.5 w-3.5 me-1.5" />
          )}
          {t("factory-stock.removeImage")}
        </Button>
      )}
    </div>
  );
}

export function LabelBannerColorCard({ c, state }: { c: BannerColor; state: BannerState }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { uploadingSlot, revertingSlot, uploadMutation, revertMutation, editingSlug } = state;
  const isUploading = uploadingSlot === c.slug;
  const isReverting = revertingSlot === c.slug;
  const isBusy = isUploading || isReverting || uploadMutation.isPending || revertMutation.isPending;
  const isEditing = editingSlug === c.slug;

  return (
    <Card data-testid={`card-banner-${c.slug}`}>
      <BannerCardHeader c={c} isEditing={isEditing} state={state} />

      <CardContent className="space-y-3">
        <BannerPreview c={c} busy={isUploading || isReverting} />
        <BannerUploadControls c={c} isUploading={isUploading} isReverting={isReverting} isBusy={isBusy} state={state} />
        <LabelBrandingPreview
          color={c}
          category={isEditing ? state.editLabel : c.label}
          colorHex={isEditing ? state.editColorHex : c.colorHex}
        />
        <p className="text-xs text-muted-foreground">{t("factory-stock.jpgPngOrWebp")}</p>
      </CardContent>
    </Card>
  );
}

function UploadingButton({
  isBusy,
  fileInputRefs,
  c,
  isUploading,
}: {
  isBusy: boolean;
  fileInputRefs: RefObject<Record<string, HTMLInputElement | null>>;
  c: BannerColor;
  isUploading: boolean;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={isBusy}
      onClick={() => fileInputRefs.current[c.slug]?.click()}
      data-testid={`button-upload-banner-${c.slug}`}
    >
      {isUploading ? (
        <Loader2 className="h-3.5 w-3.5 me-1.5 animate-spin" />
      ) : (
        <Upload className="h-3.5 w-3.5 me-1.5" />
      )}
      {isUploading ? t("factory-stock.uploading") : t("factory-stock.upload")}
    </Button>
  );
}
