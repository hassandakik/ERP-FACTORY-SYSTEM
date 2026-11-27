import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Upload } from "lucide-react";
import { accept, type RentalDocument } from "./rentalDocumentShared";

export type DocumentUpload = { file: File; name: string; replacementId?: number };

/** Pending upload/replacement chosen by the user, shared by the panel and the row Replace action. */
export function useRentalDocumentDraft() {
  const input = useRef<HTMLInputElement>(null);
  const pickerReplacement = useRef<RentalDocument | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [replacement, setReplacement] = useState<RentalDocument | null>(null);

  function reset() {
    setReplacement(null);
    setFile(null);
    setName("");
  }
  function open(target: RentalDocument | null) {
    pickerReplacement.current = target;
    setReplacement(target);
    setName(target?.displayName ?? "");
    setFile(null);
    input.current?.click();
  }
  function pick(selected: File | undefined) {
    if (!selected) return;
    const target = pickerReplacement.current;
    setReplacement(target);
    setFile(selected);
    setName(target?.displayName ?? selected.name.replace(/\.[^.]+$/, "").slice(0, 200));
  }
  return { input, file, name, setName, replacement, reset, open, pick };
}

export type RentalDocumentDraft = ReturnType<typeof useRentalDocumentDraft>;

export function RentalDocumentUploadPanel({
  draft,
  busy,
  onSave,
}: {
  draft: RentalDocumentDraft;
  busy: boolean;
  onSave: (upload: DocumentUpload) => void;
}) {
  const { file, name, replacement } = draft;
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <input
        ref={draft.input}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const selected = event.target.files?.[0];
          event.target.value = "";
          draft.pick(selected);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled={busy} onClick={() => draft.open(null)}>
          <Upload className="mr-2 h-4 w-4" /> Upload file
        </Button>
        <span className="text-xs text-muted-foreground">25 MB per document · 10 MB per image</span>
      </div>
      {replacement && !file && <p className="text-sm">Choose a replacement for {replacement.displayName}.</p>}
      {file && (
        <div className="space-y-2">
          <p className="break-all text-sm">{replacement ? "Replacing: " + replacement.displayName : file.name}</p>
          <Input
            aria-label="Document name"
            value={name}
            maxLength={200}
            onChange={(event) => draft.setName(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy}
              onClick={() =>
                onSave({ file, name: name.trim() || file.name.slice(0, 200), replacementId: replacement?.id })
              }
            >
              {busy ? "Saving…" : replacement ? "Replace file" : "Save document"}
            </Button>
            <Button variant="outline" disabled={busy} onClick={draft.reset}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
