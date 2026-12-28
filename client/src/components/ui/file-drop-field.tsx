import * as React from "react";
import { FileCheck2, UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

type FileDropFieldProps = Omit<React.ComponentPropsWithoutRef<"input">, "type" | "className"> & {
  /** Shown in place of the prompt once a file is chosen, e.g. its name. */
  selected?: React.ReactNode;
  className?: string;
};

/**
 * Upload box for one file. The browser's own file input covers the whole box, so clicking, dropping a
 * file, the keyboard and a `<label htmlFor>` all work without extra handlers.
 */
export const FileDropField = React.forwardRef<HTMLInputElement, FileDropFieldProps>(
  ({ selected, className, disabled, accept, ...input }, ref) => {
    const { t } = useModuleTranslation(shellCatalog);
    const Icon = selected ? FileCheck2 : UploadCloud;
    const formats = (accept ?? "").split(",").filter((part) => part.startsWith("."));
    return (
      <div
        className={cn(
          "relative flex min-w-0 flex-1 items-center gap-3 rounded-lg border-2 border-dashed bg-muted/30 px-4 py-4 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/40",
          disabled ? "opacity-60" : "hover:border-primary/60 hover:bg-muted/60",
          className
        )}
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 text-sm">
          <span className="block font-medium wrap-anywhere">{selected || t("shell.chooseOrDropFile")}</span>
          {formats.length > 0 && <span className="block text-xs text-muted-foreground">{formats.join(", ")}</span>}
        </span>
        <input
          ref={ref}
          type="file"
          accept={accept}
          disabled={disabled}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          {...input}
        />
      </div>
    );
  }
);
FileDropField.displayName = "FileDropField";
