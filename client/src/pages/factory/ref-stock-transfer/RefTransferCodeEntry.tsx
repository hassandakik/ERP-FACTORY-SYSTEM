import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function RefTransferCodeEntry({
  text,
  count,
  canValidate,
  onText,
  onAppend,
  onImport,
  onTemplate,
  onValidate,
}: {
  text: string;
  count: number;
  canValidate: boolean;
  onText: (value: string) => void;
  onAppend: (code: string) => void;
  onImport: (file: File) => void;
  onTemplate: () => void;
  onValidate: () => void;
}) {
  const [scan, setScan] = useState("");
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
          <Upload className="h-4 w-4" /> Import Excel / CSV
          <input
            aria-label="Import Excel REF codes"
            className="sr-only"
            type="file"
            accept=".xlsx,.csv"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onImport(file);
            }}
          />
        </label>
        <Button type="button" variant="outline" onClick={onTemplate}>
          <Download className="mr-2 h-4 w-4" /> Template
        </Button>
      </div>
      <label className="block space-y-1 text-sm">
        Paste REF codes (one per row or first Excel column)
        <Textarea rows={8} value={text} onChange={(e) => onText(e.target.value)} placeholder="REF000001" />
      </label>
      <label className="block space-y-1 text-sm">
        Scan individual REF barcode (press Enter)
        <Input
          value={scan}
          onChange={(e) => setScan(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !scan.trim()) return;
            e.preventDefault();
            onAppend(scan.trim());
            setScan("");
          }}
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">{count.toLocaleString()} REF codes entered</span>
        <Button type="button" onClick={onValidate} disabled={!canValidate}>
          Validate REF codes
        </Button>
      </div>
    </>
  );
}
