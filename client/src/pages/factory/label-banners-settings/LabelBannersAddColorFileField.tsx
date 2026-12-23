// Extracted from ./useLabelBannersSettingsState.tsx
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Upload } from "lucide-react";
import type { RefObject } from "react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function LabelBannersAddColorFileField({
  addFileInputRef,
  setAddFile,
  addFile,
}: {
  addFileInputRef: RefObject<HTMLInputElement | null>;
  setAddFile: Dispatch<SetStateAction<File | null>>;
  addFile: File | null;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">
        Banner Image <span className="text-muted-foreground">(optional)</span>
      </Label>
      <input
        aria-label="Banner Image"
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
        {addFile ? addFile.name : "Choose image"}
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
          Clear
        </button>
      )}
    </div>
  );
}
