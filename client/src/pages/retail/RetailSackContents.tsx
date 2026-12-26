import { ErrorText } from "@/components/error-help/ErrorText";
import { useSackContents } from "./useSackContents";
import { fields, empty, type ContentsProps } from "./retailSackContentsForm";
export type { SackContentsRecord, SackItem } from "./retailSackContentsForm";
import { SpreadsheetContents, SavedContents } from "./RetailSackContentsPreview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SackContentsView } from "./useSackContents";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
export function RetailSackContents(props: ContentsProps) {
  const { t } = useModuleTranslation(retailCatalog);

  const view = useSackContents(props);
  const { record, rows, quantity, average, error, notice } = view;
  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div>
        <h4 className="font-semibold">{t("retail.retailSackContents.sackItems")}</h4>
        <p className="text-sm text-muted-foreground">
          {t("retail.retailSackContents.recordThePhysicalPiecesInsideThis")}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-sm">
        <div className="rounded border p-2">
          {t("retail.retailSackContents.itemRows")} <strong className="block">{rows.length.toLocaleString()}</strong>
        </div>
        <div className="rounded border p-2">
          {t("retail.retailSackContents.totalPieces")} <strong className="block">{quantity.toLocaleString()}</strong>
        </div>
        <div className="rounded border p-2">
          {t("retail.retailSackContents.sackCost")}{" "}
          <strong className="block">
            {record.currency} {record.totalCost}
          </strong>
        </div>
        <div className="rounded border p-2">
          {t("retail.retailSackContents.averageCostPieceUsd")}{" "}
          <strong className="block">{record.contentsPreview?.averageCost ?? average ?? "—"}</strong>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{t("retail.contents.actualPieceCost")}</p>
      <ManualContents view={view} />
      <SpreadsheetContents view={view} />
      <SavedContents view={view} />
      {error && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {error}
        </ErrorText>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
    </div>
  );
}
function ManualContents({ view }: { view: SackContentsView }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { edit, form, setForm, busy, editLocked, valid, saveItem, update, setEdit, setEditVersion } = view;
  const changeText = (field: Exclude<keyof typeof form, "imageUrls">, value: string) =>
    setForm((previous) => ({ ...previous, [field]: value }));
  return (
    <section className="space-y-2 rounded-md border p-3">
      <h5 className="font-medium">
        {edit === null ? t("retail.addAProductTo") : t("retail.editItemNumber", { edit })}
      </h5>
      <div className="grid gap-2 sm:grid-cols-3">
        {fields.map(([key, label, max]) => (
          <label key={key} className="text-sm">
            {label()}
            <Input
              disabled={editLocked}
              value={form[key]}
              maxLength={max}
              onChange={(e) => changeText(key, e.currentTarget.value)}
            />
          </label>
        ))}
        <label className="text-sm">
          {t("retail.retailSackContents.quantity")}
          <Input
            inputMode="numeric"
            disabled={editLocked}
            value={form.quantity}
            onChange={(e) => changeText("quantity", e.currentTarget.value)}
          />
        </label>
        <label className="text-sm">
          {t("retail.retailSackContents.sellingPriceUsd")}
          <Input
            inputMode="decimal"
            disabled={editLocked}
            value={form.sellingPrice}
            onChange={(e) => changeText("sellingPrice", e.currentTarget.value)}
          />
        </label>
      </div>
      <ItemPhotos view={view} />
      <div className="flex gap-2">
        <Button disabled={busy || !valid} onClick={saveItem}>
          {update.isPending ? t("retail.saving") : edit === null ? t("retail.addItem") : t("retail.saveChanges")}
        </Button>
        {edit !== null && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              setEdit(null);
              setEditVersion(null);
              setForm(empty());
            }}
          >
            {t("retail.retailSackContents.cancelEdit")}
          </Button>
        )}
      </div>
    </section>
  );
}
function ItemPhotos({ view }: { view: SackContentsView }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { form, setForm, editLocked, addPhoto } = view;
  return (
    <div className="flex flex-wrap gap-2 items-center">
      {form.imageUrls.map((url) => (
        <div key={url} className="flex flex-col items-center">
          <img src={url} alt={t("retail.retailSackContents.itemPhoto")} className="h-16 w-16 rounded object-cover" />
          <Button
            size="sm"
            variant="ghost"
            disabled={editLocked}
            onClick={() => setForm((p) => ({ ...p, imageUrls: p.imageUrls.filter((v) => v !== url) }))}
          >
            {t("retail.retailSackContents.remove")}
          </Button>
        </div>
      ))}
      <label className="text-sm">
        {t("retail.retailSackContents.itemPhotosOptionalMax4")}
        <Input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          disabled={editLocked || form.imageUrls.length >= 4}
          onChange={(e) => {
            const input = e.target.files?.[0];
            e.target.value = "";
            if (input) void addPhoto(input);
          }}
        />
      </label>
    </div>
  );
}
