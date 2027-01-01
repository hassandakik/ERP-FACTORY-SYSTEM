import { z } from "zod";
import { errorToast } from "@/lib/errorToast";
import { DataTable } from "@/components/ui/data-table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useEffect, useMemo, useState, useCallback } from "react";
import { Download, Languages, Pencil, Search, Upload } from "lucide-react";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { jsonRequest, type FrenchCatalogRow, type PreviewRow } from "./FactoryFrenchCatalogManagerHelpers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { productNamesCatalog, productNamesText, ProductNamesMessage } from "@/i18n/catalog/product-names";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormTextField, FormTextareaField } from "@/components/form-dialog/FormDialogFields";

const ACTIONS_HEADING = (
  <span className="sr-only">
    <ProductNamesMessage k="product-names.actions" />
  </span>
);

export function FactoryFrenchCatalogManager() {
  const { t, tNode } = useModuleTranslation(productNamesCatalog);
  const { language } = useApplicationLanguage();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<FrenchCatalogRow[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | "missing" | "complete">("all");
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<FrenchCatalogRow | null>(null);
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);

  const readyPreviewRows = useMemo(() => previewRows.filter((row) => row.status === "ready"), [previewRows]);

  const loadRows = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ q: query, status });
      setRows(await jsonRequest(`/api/factory/french-catalog?${params}`));
    } catch (error) {
      toast({
        title: productNamesText("product-names.unableLoadFrench"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [query, status, toast]);

  useEffect(() => {
    if (open) void loadRows();
  }, [loadRows, open, status]);

  const downloadTemplate = async () => {
    try {
      await downloadFromUrl("/api/factory/french-catalog/template", {
        fileName: exportFileName("french catalog template", "xlsx"),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : t("product-names.pleaseTryAgain");
      toast(errorToast(t("product-names.exportFailed"), reason));
    }
  };

  const previewWorkbook = async (file: File) => {
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch("/api/factory/french-catalog/import/preview", {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload?.message || t("product-names.unableToPreviewWorkbook"));
      setPreviewRows(payload.rows ?? []);
      toast({
        title: t("product-names.workbookPreviewReady"),
        description: t("product-names.rowsReadyApply", { readyRows: payload.readyRows ?? 0 }),
      });
    } catch (error) {
      toast({
        title: t("product-names.workbookPreview"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  };

  const applyWorkbook = async () => {
    try {
      const result = await jsonRequest("/api/factory/french-catalog/import/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: readyPreviewRows }),
      });
      toast({
        title: t("product-names.frenchTranslations"),
        description: t("product-names.productsCategories", {
          updatedProducts: result.updatedProducts,
          updatedCategories: result.updatedCategories,
        }),
      });
      setPreviewRows([]);
      await loadRows();
    } catch (error) {
      toast({
        title: t("product-names.importFailed"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  };

  if (language !== "fr") return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="mb-3">
          <Languages /> {t("product-names.gRerLesTraductions")}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-6xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("product-names.traductionsFranAises")}</DialogTitle>
          <DialogDescription>{t("product-names.modifierRechercherEt")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-2">
          <div className="flex min-w-64 flex-1 gap-2">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("product-names.rechercherCode")}
              onKeyDown={(event) => event.key === "Enter" && void loadRows()}
            />
            <Button type="button" variant="outline" onClick={() => void loadRows()} isLoading={loading}>
              <Search /> {t("product-names.rechercher")}
            </Button>
          </div>
          <Select value={status} onValueChange={(value) => setStatus(value as typeof status)}>
            <SelectTrigger className="w-auto" aria-label={t("product-names.statutDeTraduction")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("product-names.toutes")}</SelectItem>
              <SelectItem value="missing">{t("product-names.traductionManquante")}</SelectItem>
              <SelectItem value="complete">{t("product-names.traductionComplTe")}</SelectItem>
            </SelectContent>
          </Select>
          <Button type="button" variant="outline" onClick={() => void downloadTemplate()}>
            <Download /> {t("product-names.modLeExcel")}
          </Button>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium">
            <Upload className="h-4 w-4" /> {t("product-names.importerExcel")}
            <input
              className="hidden"
              type="file"
              accept=".xlsx"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void previewWorkbook(file);
                event.currentTarget.value = "";
              }}
            />
          </label>
        </div>

        {previewRows.length > 0 && (
          <div className="rounded-md border p-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="text-sm">
                {tNode("product-names.prTesInconnues", {
                  count: readyPreviewRows.length,
                  value: previewRows.length - readyPreviewRows.length,
                })}
              </span>
              <Button type="button" onClick={() => void applyWorkbook()} disabled={readyPreviewRows.length === 0}>
                {t("product-names.appliquerLesLignes")}
              </Button>
            </div>
          </div>
        )}

        <FrenchCatalogTable rows={rows} onEdit={setEditing} />

        <FrenchTranslationDialog
          row={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await loadRows();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

const frenchTextSchema = z.object({ nameFr: z.string(), categoryNameFr: z.string(), descriptionFr: z.string() });

/** The French name, category and description of one product. */
function FrenchTranslationDialog({
  row,
  onClose,
  onSaved,
}: {
  row: FrenchCatalogRow | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { t } = useModuleTranslation(productNamesCatalog);
  const { toast } = useToast();
  const form = useFormDialogForm(frenchTextSchema, { nameFr: "", categoryNameFr: "", descriptionFr: "" });
  const save = async ({ nameFr, categoryNameFr, descriptionFr }: z.infer<typeof frenchTextSchema>) => {
    if (!row) return;
    const patch = (path: string, body: Record<string, string>) =>
      jsonRequest(path, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    try {
      await patch(`/api/factory/french-catalog/products/${row.id}`, { nameFr, descriptionFr });
      if (row.categoryId) {
        await patch(`/api/factory/french-catalog/categories/${row.categoryId}`, { nameFr: categoryNameFr });
      }
    } catch (error) {
      toast(errorToast(t("product-names.unableSave"), error instanceof Error ? error.message : String(error)));
      throw error;
    }
    toast({ title: t("product-names.frenchTranslation") });
    await onSaved();
  };
  return (
    <FormDialog
      open={Boolean(row)}
      onOpenChange={(next) => !next && onClose()}
      form={form}
      resetValues={() => ({
        nameFr: row?.nameFr ?? "",
        categoryNameFr: row?.categoryNameFr ?? "",
        descriptionFr: row?.descriptionFr ?? "",
      })}
      title={t("product-names.modifierLaTraduction")}
      description={`${row?.articleCode} · ${row?.nameEn}`}
      onSubmit={save}
      otherErrors="caller"
      submit={{ label: t("product-names.enregistrer") }}
      cancel={{ label: t("product-names.annuler") }}
    >
      <FormTextField control={form.control} name="nameFr" label={t("product-names.nomFranAis")} />
      <FormTextField control={form.control} name="categoryNameFr" label={t("product-names.catGorieFranAise")} />
      <FormTextareaField control={form.control} name="descriptionFr" label={t("product-names.descriptionFranAise")} />
    </FormDialog>
  );
}

function FrenchCatalogTable({ rows, onEdit }: { rows: FrenchCatalogRow[]; onEdit: (row: FrenchCatalogRow) => void }) {
  const { t } = useModuleTranslation(productNamesCatalog);
  return (
    <DataTable
      columns={[
        { id: "code", header: t("product-names.code"), className: "font-mono", cell: (row) => row.articleCode },
        { id: "english", header: t("product-names.anglais"), cell: (row) => row.nameEn },
        {
          id: "french",
          header: t("product-names.franAis"),
          cell: (row) => row.nameFr || <span className="text-muted-foreground">{t("product-names.manquante")}</span>,
        },
        { id: "category", header: t("product-names.catGorieFr"), cell: (row) => row.categoryNameFr || "—" },
        {
          id: "state",
          header: t("product-names.tat"),
          cell: (row) => (row.nameFr ? t("product-names.complTe") : t("product-names.manquante")),
        },
        {
          id: "actions",
          header: ACTIONS_HEADING,
          phone: "actions",
          cell: (row) => (
            <Button type="button" size="sm" variant="ghost" onClick={() => onEdit(row)}>
              <Pencil /> {t("product-names.modifier")}
            </Button>
          ),
        },
      ]}
      rows={rows}
      rowKey={(row) => row.id}
    />
  );
}
