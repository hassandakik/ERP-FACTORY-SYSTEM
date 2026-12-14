// Extracted from ./LabelBannersSettings.tsx: the card of one banner color (rename, recolor, upload, revert, delete).
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Upload, Download, RotateCcw, CheckCircle, Pencil, Trash2, X, Check } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { downloadBlob } from "@/lib/downloadBlob";
import { confirmAction } from "@/components/ConfirmHost";
import { fetchLabelBannerDownload, getLabelBannerImageUrl } from "@/lib/labelHtmlHelpers";
import type { useLabelBannersSettingsState } from "./useLabelBannersSettingsState";

type BannerState = ReturnType<typeof useLabelBannersSettingsState>;
type BannerColor = BannerState["colors"][number];

function BannerEditActions({
  c,
  state,
}: {
  c: BannerColor;
  state: Pick<BannerState, "editMutation" | "editLabel" | "editColorHex" | "setEditingSlug">;
}) {
  const { editMutation, editLabel, editColorHex, setEditingSlug } = state;
  return (
    <>
      <Button
        aria-label="Save"
        size="icon"
        variant="ghost"
        className="h-7 w-7"
        onClick={() => editMutation.mutate({ slug: c.slug, label: editLabel, colorHex: editColorHex })}
        disabled={editMutation.isPending}
        data-testid={`button-save-edit-${c.slug}`}
      >
        {editMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
      </Button>
      <Button
        aria-label="Cancel"
        size="icon"
        variant="ghost"
        className="h-7 w-7"
        onClick={() => setEditingSlug(null)}
        data-testid={`button-cancel-edit-${c.slug}`}
      >
        <X className="h-3.5 w-3.5" />
      </Button>
    </>
  );
}

function BannerViewActions({ c, state }: { c: BannerColor; state: Pick<BannerState, "startEdit" | "deleteMutation"> }) {
  const { startEdit, deleteMutation } = state;
  return (
    <>
      <Button
        aria-label="Edit"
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
          aria-label="Delete"
          size="icon"
          variant="ghost"
          className="h-7 w-7 text-destructive"
          onClick={async () => {
            const confirmed = await confirmAction({
              title: "Delete this label banner?",
              confirmText: "Delete",
              tone: "destructive",
            });
            if (confirmed) deleteMutation.mutate(c.slug);
          }}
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
              Custom
            </span>
          )}
          {isEditing ? <BannerEditActions c={c} state={state} /> : <BannerViewActions c={c} state={state} />}
        </div>
      </div>
      {isEditing ? (
        <div className="flex items-center gap-2 mt-1">
          <Label className="text-xs text-muted-foreground shrink-0">Color</Label>
          <input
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
          {c.isDefault ? "Built-in color" : "Custom color"} · <span className="font-mono">{c.slug}</span>
        </CardDescription>
      )}
    </CardHeader>
  );
}

function BannerPreview({ c, busy }: { c: BannerColor; busy: boolean }) {
  const ts = c.lastModified ?? 0;
  return (
    <div className="relative rounded-md overflow-hidden border bg-muted h-20 flex items-center justify-center">
      {c.hasCustom ? (
        <img
          key={ts}
          src={getLabelBannerImageUrl(c.slug, c.lastModified)}
          alt={`${c.label} banner`}
          className="w-full h-full object-cover"
          loading="lazy"
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = "none";
          }}
          data-testid={`img-banner-preview-${c.slug}`}
        />
      ) : (
        <span className="text-xs text-muted-foreground">No image uploaded</span>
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
  const { toast } = useToast();
  const [downloading, setDownloading] = useState(false);

  async function handleDownload() {
    setDownloading(true);
    try {
      // Download the full-resolution image, never the small preview thumbnail.
      const response = await fetchLabelBannerDownload(c.slug, c.lastModified);
      if (!response.ok) throw new Error(`Image unavailable (${response.status})`);
      const blob = await response.blob();
      const extension =
        blob.type === "image/jpeg"
          ? "jpg"
          : blob.type === "image/png"
            ? "png"
            : blob.type === "image/webp"
              ? "webp"
              : null;
      if (!extension || !blob.size) throw new Error("The server did not return a valid banner image.");
      downloadBlob(blob, `hmd-${c.slug}.${extension}`);
    } catch (error) {
      toast({
        title: "Banner download failed",
        description: error instanceof Error ? error.message : "Please try again.",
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
      onClick={handleDownload}
      data-testid={`button-download-banner-${c.slug}`}
    >
      {downloading ? (
        <Loader2 className="h-3.5 w-3.5 me-1.5 animate-spin" />
      ) : (
        <Download className="h-3.5 w-3.5 me-1.5" />
      )}
      {downloading ? "Downloading…" : "Download"}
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
  const { fileInputRefs, uploadMutation, revertMutation } = state;
  return (
    <div className="flex gap-2 flex-wrap">
      <input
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
        {isUploading ? "Uploading…" : "Upload"}
      </Button>
      <BannerDownloadButton c={c} disabled={isBusy} />
      {c.hasCustom && (
        <Button
          size="sm"
          variant="ghost"
          disabled={isBusy}
          onClick={async () => {
            if (
              await confirmAction({
                title: "Remove uploaded banner image?",
                confirmText: "Remove image",
                tone: "destructive",
              })
            ) {
              revertMutation.mutate(c.slug);
            }
          }}
          data-testid={`button-revert-banner-${c.slug}`}
        >
          {isReverting ? (
            <Loader2 className="h-3.5 w-3.5 me-1.5 animate-spin" />
          ) : (
            <RotateCcw className="h-3.5 w-3.5 me-1.5" />
          )}
          Remove image
        </Button>
      )}
    </div>
  );
}

export function LabelBannerColorCard({ c, state }: { c: BannerColor; state: BannerState }) {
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
        <p className="text-xs text-muted-foreground">JPG, PNG or WEBP · max 5 MB</p>
      </CardContent>
    </Card>
  );
}
