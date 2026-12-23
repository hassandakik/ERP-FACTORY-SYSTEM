// Extracted from ./LabelBannersSettings.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Plus, X } from "lucide-react";
import { LabelBannersAddColorFileField } from "./LabelBannersAddColorFileField";
import { useLabelBannersSettingsData, type ColorRow } from "./useLabelBannersSettingsData";
import { voidAsync } from "@/lib/voidAsync";

function slugify(label: string): string {
  return label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function useLabelBannersSettingsState() {
  const labelBannersSettingsData = useLabelBannersSettingsData();
  const {
    fileInputRefs,
    addFileInputRef,
    uploadingSlot,
    revertingSlot,
    editingSlug,
    setEditingSlug,
    editLabel,
    setEditLabel,
    editColorHex,
    setEditColorHex,
    addOpen,
    setAddOpen,
    addLabel,
    setAddLabel,
    addColorHex,
    setAddColorHex,
    addFile,
    setAddFile,
    addingColor,
    isLoading,
    loadFailed,
    refetch,
    colors,
    uploadMutation,
    revertMutation,
    editMutation,
    deleteMutation,
    handleAddSubmit,
  } = labelBannersSettingsData;

  const startEdit = (c: ColorRow) => {
    setEditingSlug(c.slug);
    setEditLabel(c.label);
    setEditColorHex(c.colorHex);
  };

  const slugPreview = slugify(addLabel);
  return {
    addColorHex,
    addFile,
    addFileInputRef,
    addLabel,
    addOpen,
    addingColor,
    colors,
    deleteMutation,
    editColorHex,
    editLabel,
    editMutation,
    editingSlug,
    fileInputRefs,
    handleAddSubmit,
    isLoading,
    loadFailed,
    refetch,
    revertMutation,
    revertingSlot,
    setAddColorHex,
    setAddFile,
    setAddLabel,
    setAddOpen,
    setEditColorHex,
    setEditLabel,
    setEditingSlug,
    slugPreview,
    startEdit,
    uploadMutation,
    uploadingSlot,
  };
}

export function LabelBannersSettingsCardAddColorForm({
  addColorHex,
  addFile,
  addFileInputRef,
  addLabel,
  addingColor,
  handleAddSubmit,
  setAddColorHex,
  setAddFile,
  setAddLabel,
  setAddOpen,
  slugPreview,
}: Pick<
  ReturnType<typeof useLabelBannersSettingsState>,
  | "addColorHex"
  | "addFile"
  | "addFileInputRef"
  | "addLabel"
  | "addingColor"
  | "handleAddSubmit"
  | "setAddColorHex"
  | "setAddFile"
  | "setAddLabel"
  | "setAddOpen"
  | "slugPreview"
>) {
  return (
    <Card data-testid="card-add-color-form">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center justify-between flex-wrap gap-1">
          Add New Color
          <Button
            aria-label="Cancel"
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            onClick={() => {
              setAddOpen(false);
              setAddLabel("");
              setAddFile(null);
            }}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1">
          <Label htmlFor="add-color-name" className="text-xs">
            Name
          </Label>
          <Input
            id="add-color-name"
            placeholder="e.g. Blue Ocean"
            value={addLabel}
            onChange={(e) => setAddLabel(e.target.value)}
            data-testid="input-add-color-label"
          />
          {addLabel && (
            <p className="text-xs text-muted-foreground">
              Slug: <span className="font-mono">{slugPreview || "…"}</span>
            </p>
          )}
        </div>

        <div className="space-y-1">
          <Label htmlFor="add-color-dot" className="text-xs">
            Dot Color
          </Label>
          <div className="flex items-center gap-2">
            <input
              id="add-color-dot"
              type="color"
              value={addColorHex}
              onChange={(e) => setAddColorHex(e.target.value)}
              className="h-8 w-14 rounded-sm cursor-pointer border border-border bg-transparent p-0.5"
              data-testid="input-add-color-hex"
            />
            <span className="text-xs text-muted-foreground font-mono">{addColorHex}</span>
          </div>
        </div>

        <LabelBannersAddColorFileField addFileInputRef={addFileInputRef} setAddFile={setAddFile} addFile={addFile} />

        <Button
          size="sm"
          className="w-full"
          disabled={addingColor || !addLabel.trim()}
          onClick={voidAsync(handleAddSubmit)}
          data-testid="button-add-color-submit"
        >
          {addingColor ? (
            <Loader2 className="h-3.5 w-3.5 me-1.5 animate-spin" />
          ) : (
            <Plus className="h-3.5 w-3.5 me-1.5" />
          )}
          {addingColor ? "Adding…" : "Add Color"}
        </Button>
      </CardContent>
    </Card>
  );
}
