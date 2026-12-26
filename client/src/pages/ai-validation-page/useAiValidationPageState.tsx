// Extracted from ./AiValidationPage.tsx to keep that module under the source-size cap.
import { saveErrorToast } from "@/lib/saveErrorToast";
import { useCallback, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import { FileSpreadsheet, Upload, X } from "lucide-react";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { aiValidationPageCatalog, aiValidationPageText } from "@/i18n/catalog/ai-validation-page";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ValidationItem {
  row?: number;
  value?: string;
  message: string;
  detail?: string;
}

interface SuggestedFix {
  original: string;
  suggested: string;
  reason: string;
}

interface ValidationSummary {
  message?: string;
  codeColumn?: string;
  nameColumn?: string;
  totalChecked?: number;
  found?: number;
  missing?: number;
  duplicateInFile?: number;
  closeMatches?: number;
  duplicateGroups?: number;
  duplicateItems?: number;
}

interface ValidationResult {
  validationType: string;
  file1Name: string | null;
  file2Name: string | null;
  summary: ValidationSummary;
  errors: ValidationItem[];
  warnings: ValidationItem[];
  suggestedFixes: SuggestedFix[];
  cleanedExcel: string | null;
}

// ─── Constants ────────────────────────────────────────────────────────────────

export const VALIDATION_TYPES = [
  {
    value: "item_code_check",
    get label() {
      return aiValidationPageText("ai-validation-page.itemCodeCheck");
    },
    twoFiles: false,
    implemented: true,
  },
  {
    value: "duplicate_name_check",
    get label() {
      return aiValidationPageText("ai-validation-page.duplicateNameCheck");
    },
    twoFiles: false,
    implemented: true,
  },
  {
    value: "statement_compare",
    get label() {
      return aiValidationPageText("ai-validation-page.statementCompare");
    },
    twoFiles: true,
    implemented: false,
  },
  {
    value: "po_compare",
    get label() {
      return aiValidationPageText("ai-validation-page.poCompare");
    },
    twoFiles: true,
    implemented: false,
  },
  {
    value: "amount_total_check",
    get label() {
      return aiValidationPageText("ai-validation-page.amountTotalCheck");
    },
    twoFiles: false,
    implemented: false,
  },
  {
    value: "currency_conversion_check",
    get label() {
      return aiValidationPageText("ai-validation-page.currencyConversionCheck");
    },
    twoFiles: false,
    implemented: false,
  },
];

// ─── Sub-components ───────────────────────────────────────────────────────────

interface FileDropZoneProps {
  label: string;
  file: File | null;
  onFile: (f: File | null) => void;
  testId: string;
}

export function FileDropZone({ label, file, onFile, testId }: FileDropZoneProps) {
  const { t: mt } = useModuleTranslation(aiValidationPageCatalog);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const f = e.dataTransfer.files[0];
      if (f) onFile(f);
    },
    [onFile]
  );

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) onFile(f);
    e.target.value = "";
  };

  return (
    <div
      data-testid={testId}
      {...activationProps(() => inputRef.current?.click())}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={[
        "flex flex-col items-center justify-center gap-2 p-6 rounded-md border-2 border-dashed cursor-pointer transition-colors",
        dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50",
      ].join(" ")}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={handleChange}
        data-testid={`${testId}-input`}
      />
      {file ? (
        <div className="flex items-center gap-2 w-full">
          <FileSpreadsheet className="w-5 h-5 text-primary shrink-0" />
          <span className="text-sm font-medium truncate flex-1">{file.name}</span>
          <Button
            aria-label={mt("ai-validation-page.clear")}
            size="icon"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              onFile(null);
            }}
            data-testid={`${testId}-clear`}
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
      ) : (
        <>
          <Upload className="w-8 h-8 text-muted-foreground" />
          <p className="text-sm font-medium">{label}</p>
          <p className="text-xs text-muted-foreground">{mt("ai-validation-page.xlsxXlsCsv")}</p>
        </>
      )}
    </div>
  );
}

export interface SummaryCardProps {
  label: string;
  value: number | string;
  variant?: "default" | "good" | "bad" | "warn";
}

export function useAiValidationPageState() {
  const { t: mt } = useModuleTranslation(aiValidationPageCatalog);
  const { toast } = useToast();
  const [file1, setFile1] = useState<File | null>(null);
  const [file2, setFile2] = useState<File | null>(null);
  const [validationType, setValidationType] = useState<string>("");
  const [result, setResult] = useState<ValidationResult | null>(null);

  const selectedType = VALIDATION_TYPES.find((t) => t.value === validationType);
  const needsTwoFiles = selectedType?.twoFiles ?? false;

  const runMutation = useMutation({
    mutationFn: async () => sendValidation(file1, validationType, file2, needsTwoFiles),
    onSuccess: (data) => {
      setResult(data);
    },
    onError: saveErrorToast(toast, { title: mt("ai-validation-page.validationFailed") }),
  });

  const downloadCleaned = () => {
    if (!result?.cleanedExcel) return;
    const bytes = Uint8Array.from(atob(result.cleanedExcel), (c) => c.charCodeAt(0));
    const blob = new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    downloadBlob(blob, exportFileName(`validation ${result.validationType}`, "xlsx"));
  };
  // Build summary cards for the result
  const summaryCards = (): SummaryCardProps[] => {
    if (!result) return [];
    const s = result.summary;
    const cards: SummaryCardProps[] = [];
    if (typeof s.totalChecked === "number")
      cards.push({ label: mt("ai-validation-page.totalRows"), value: s.totalChecked });
    const foundVariant = (count: number) => (count > 0 ? "good" : "default");
    if (typeof s.found === "number")
      cards.push({ label: mt("ai-validation-page.found"), value: s.found, variant: foundVariant(s.found) });
    const missingCard = (count: number): SummaryCardProps => ({
      label: mt("ai-validation-page.missing"),
      value: count,
      variant: count > 0 ? "bad" : "good",
    });
    if (typeof s.missing === "number") cards.push(missingCard(s.missing));
    if (typeof s.duplicateInFile === "number")
      cards.push({
        label: mt("ai-validation-page.duplicatesFile"),
        value: s.duplicateInFile,
        variant: s.duplicateInFile > 0 ? "bad" : "good",
      });
    const addCloseMatches = (count: number) =>
      cards.push({ label: mt("ai-validation-page.closeMatches"), value: count, variant: count > 0 ? "warn" : "good" });
    if (typeof s.closeMatches === "number") addCloseMatches(s.closeMatches);
    if (typeof s.duplicateGroups === "number")
      cards.push({
        label: mt("ai-validation-page.duplicateGroups"),
        value: s.duplicateGroups,
        variant: s.duplicateGroups > 0 ? "warn" : "good",
      });
    if (typeof s.duplicateItems === "number")
      cards.push({
        label: mt("ai-validation-page.affectedRows"),
        value: s.duplicateItems,
        variant: s.duplicateItems > 0 ? "warn" : "good",
      });
    return cards;
  };
  return {
    downloadCleaned,
    file1,
    file2,
    needsTwoFiles,
    result,
    runMutation,
    setFile1,
    setFile2,
    setValidationType,
    summaryCards,
    validationType,
  };
}

async function sendValidation(file1: File | null, validationType: string, file2: File | null, needsTwoFiles: boolean) {
  if (!file1) throw new Error(aiValidationPageText("ai-validation-page.pleaseUploadAFile"));
  if (!validationType) throw new Error(aiValidationPageText("ai-validation-page.pleaseSelectAValidation"));

  // Fetch CSRF token before multipart upload
  const csrfRes = await fetch("/api/csrf-token", { credentials: "include" });
  const csrfData = await csrfRes.json().catch(() => ({}));
  const csrfToken = typeof csrfData?.csrfToken === "string" ? csrfData.csrfToken : null;

  const form = new FormData();
  form.append("file1", file1);
  if (file2 && needsTwoFiles) form.append("file2", file2);
  form.append("validationType", validationType);

  const res = await fetch("/api/ai-validation/run", {
    method: "POST",
    body: form,
    credentials: "include",
    headers: {
      ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
    },
  });

  if (!res.ok) {
    const err = await res
      .json()
      .catch(() => ({ message: aiValidationPageText("ai-validation-page.validationFailed") }));
    throw new Error(err.message || aiValidationPageText("ai-validation-page.validationFailed"));
  }
  return res.json() as Promise<ValidationResult>;
}
