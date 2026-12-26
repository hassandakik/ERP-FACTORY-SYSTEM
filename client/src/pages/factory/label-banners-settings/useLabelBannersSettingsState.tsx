import type { Dispatch, SetStateAction } from "react";
// Extracted from ./LabelBannersSettings.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Plus, X } from "lucide-react";
import { LabelBannersAddColorFileField } from "./LabelBannersAddColorFileField";
import { useLabelBannersSettingsData, type ColorRow } from "./useLabelBannersSettingsData";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

function slugify(label: string): string {
  return label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function useLabelBannersSettingsState() {
  const data = useLabelBannersSettingsData();

  const startEdit = (c: ColorRow) => {
    data.setEditingSlug(c.slug);
    data.setEditLabel(c.label);
    data.setEditColorHex(c.colorHex);
  };

  return { ...data, startEdit, slugPreview: slugify(data.addLabel) };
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
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <Card data-testid="card-add-color-form">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center justify-between flex-wrap gap-1">
          {t("factory-stock.addNewColor")}
          <Button
            aria-label={t("factory-stock.cancel")}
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
            {t("factory-stock.name")}
          </Label>
          <EGBlueOceanSection addLabel={addLabel} setAddLabel={setAddLabel} />
          {addLabel && (
            <p className="text-xs text-muted-foreground">
              {tNode("factory-stock.slug", { slugPreview: <span className="font-mono">{slugPreview || "…"}</span> })}
            </p>
          )}
        </div>

        <DotColorField addColorHex={addColorHex} setAddColorHex={setAddColorHex} />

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
          {addingColor ? t("factory-stock.adding") : t("factory-stock.addColor")}
        </Button>
      </CardContent>
    </Card>
  );
}

function DotColorField({
  addColorHex,
  setAddColorHex,
}: {
  addColorHex: string;
  setAddColorHex: (value: string) => void;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="space-y-1">
      <Label htmlFor="add-color-dot" className="text-xs">
        {t("factory-stock.dotColor")}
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
  );
}

function EGBlueOceanSection({
  addLabel,
  setAddLabel,
}: {
  addLabel: string;
  setAddLabel: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Input
      id="add-color-name"
      placeholder={t("factory-stock.eGBlueOcean")}
      value={addLabel}
      onChange={(e) => setAddLabel(e.target.value)}
      data-testid="input-add-color-label"
    />
  );
}
