// Extracted from ./useLabelBannersSettingsState.tsx
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Upload } from "lucide-react";
import type { RefObject } from "react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export function LabelBannersAddColorFileField({
  addFileInputRef,
  setAddFile,
  addFile,
}: {
  addFileInputRef: RefObject<HTMLInputElement | null>;
  setAddFile: Dispatch<SetStateAction<File | null>>;
  addFile: File | null;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="space-y-1">
      <Label className="text-xs">
        {t("factory-stock.bannerImage")} <span className="text-muted-foreground">{t("factory-stock.optional")}</span>
      </Label>
      <input
        aria-label={t("factory-stock.bannerImage")}
        ref={addFileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(e) => setAddFile(e.target.files?.[0] ?? null)}
        data-testid="input-add-color-file"
      />
      <Button
        size="sm"
        variant="outline"
        onClick={() => addFileInputRef.current?.click()}
        data-testid="button-add-color-choose-file"
      >
        <Upload className="h-3.5 w-3.5 me-1.5" />
        {addFile ? addFile.name : t("factory-stock.chooseImage")}
      </Button>
      {addFile && (
        <button
          type="button"
          className="ms-2 text-xs text-muted-foreground underline"
          onClick={() => {
            setAddFile(null);
            if (addFileInputRef.current) addFileInputRef.current.value = "";
          }}
        >
          {t("factory-stock.clear")}
        </button>
      )}
    </div>
  );
}
