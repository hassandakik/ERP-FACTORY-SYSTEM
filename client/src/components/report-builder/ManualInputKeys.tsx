import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { manualEntry, type ManualEntry } from "./sourceBindingModel";
import type { SourceMappingDraft } from "./useSourceMappingDraft";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";

function isManualKind(k: string): k is ManualEntry["kind"] {
  return k === "money" || k === "quantity" || k === "text" || k === "date" || k === "boolean";
}
function ManualUnitInput({ draft }: { draft: SourceMappingDraft }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const { manualKind, manualUnit, setManualUnit } = draft;
  if (manualKind !== "money" && manualKind !== "quantity") return null;
  return (
    <Input
      aria-label={manualKind === "money" ? t("report-builder.manualCurrency") : t("report-builder.manualQuantityUnit")}
      value={manualUnit}
      maxLength={manualKind === "money" ? 3 : 50}
      onChange={(e) => setManualUnit(e.target.value)}
    />
  );
}
/** Typed manual input keys owned by this template; values are entered separately. */
export function ManualInputKeys({ draft }: { draft: SourceMappingDraft }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const { manualEntries, setManualEntries, manualKey, setManualKey, manualKind, setManualKind, setManualUnit } = draft;
  const addKey = () => {
    const key = manualKey.trim();
    setManualEntries([...manualEntries, manualEntry(key, manualKind, draft.manualUnit)]);
    setManualKey("");
    setManualUnit("");
  };
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">{t("report-builder.selectOwningCompany")}</p>
      {manualEntries.map((entry) => (
        <div key={entry.key} className="flex justify-between gap-2 text-sm">
          <span>
            {entry.key} · {entry.kind}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setManualEntries(manualEntries.filter((e) => e.key !== entry.key))}
          >
            {t("report-builder.remove")}
          </Button>
        </div>
      ))}
      <Input
        aria-label={t("report-builder.manualInputKey")}
        value={manualKey}
        maxLength={80}
        onChange={(e) => setManualKey(e.target.value)}
      />
      <select
        aria-label={t("report-builder.manualInputType")}
        className="w-full rounded border bg-background p-2"
        value={manualKind}
        onChange={(e) => {
          const k = e.target.value;
          if (isManualKind(k)) {
            setManualKind(k);
            setManualUnit("");
          }
        }}
      >
        <option value="money">{t("report-builder.money")}</option>
        <option value="quantity">{t("report-builder.quantity")}</option>
        <option value="text">{t("report-builder.text")}</option>
        <option value="date">{t("report-builder.date")}</option>
        <option value="boolean">{t("report-builder.boolean")}</option>
      </select>
      <ManualUnitInput draft={draft} />
      <Button
        type="button"
        variant="outline"
        disabled={
          !manualKey.trim() || manualEntries.length >= 100 || manualEntries.some((e) => e.key === manualKey.trim())
        }
        onClick={addKey}
      >
        {t("report-builder.addInputKey")}
      </Button>
    </div>
  );
}
