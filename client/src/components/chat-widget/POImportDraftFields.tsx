// Extracted from ./POImportDraftCard.tsx
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { POImportDraft } from "./chatWidgetTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";

export function POImportDraftFields({
  poNumber,
  setPoNumber,
  containerNumber,
  setContainerNumber,
  importDate,
  setImportDate,
  requiresCurrencyConfirmation,
  currencyConfirmed,
  currency,
  setCurrency,
  setCurrencyConfirmed,
  draft,
  supplierId,
  setSupplierId,
}: {
  poNumber: string;
  setPoNumber: Dispatch<SetStateAction<string>>;
  containerNumber: string;
  setContainerNumber: Dispatch<SetStateAction<string>>;
  importDate: string;
  setImportDate: Dispatch<SetStateAction<string>>;
  requiresCurrencyConfirmation: boolean;
  currencyConfirmed: boolean;
  currency: string;
  setCurrency: Dispatch<SetStateAction<string>>;
  setCurrencyConfirmed: Dispatch<SetStateAction<boolean>>;
  draft: POImportDraft;
  supplierId: number | null;
  setSupplierId: Dispatch<SetStateAction<number | null>>;
}) {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <div className="px-3 pt-2 pb-1 grid grid-cols-1 min-[480px]:grid-cols-2 gap-x-3 gap-y-1.5">
      <PoNumberSection poNumber={poNumber} setPoNumber={setPoNumber} />
      <label className="block">
        <span className="block text-[11px] text-muted-foreground mb-0.5">{t("chat.container")}</span>
        <Input
          value={containerNumber}
          onChange={(e) => setContainerNumber(e.target.value)}
          className="h-7 text-xs"
          placeholder={t("chat.cont001")}
          data-testid="input-container-number"
        />
      </label>
      <label className="block">
        <span className="block text-[11px] text-muted-foreground mb-0.5">{t("chat.importDate")}</span>
        <Input
          type="date"
          value={importDate}
          onChange={(e) => setImportDate(e.target.value)}
          className="h-7 text-xs"
          data-testid="input-import-date"
        />
      </label>
      {requiresCurrencyConfirmation && (
        <div>
          <p className="text-[11px] text-muted-foreground mb-0.5">
            {t("chat.invoiceCurrency")}{" "}
            {!currencyConfirmed && <span className="text-warning-soft-foreground">{t("chat.confirm")}</span>}
          </p>
          <Select
            value={currencyConfirmed ? currency : ""}
            onValueChange={(v) => {
              setCurrency(v === "ZMW" ? "ZMW" : "USD");
              setCurrencyConfirmed(true);
            }}
          >
            <SelectTrigger
              className="h-7 text-xs"
              aria-label={t("chat.invoiceCurrency")}
              data-testid="select-po-draft-currency"
            >
              <SelectValue placeholder={t("chat.sheetSaysConfirmUsd", { currency: String(draft.currency) })} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="USD">{t("chat.usdDollars")}</SelectItem>
              <SelectItem value="ZMW">{t("chat.zmwKwachaK")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}
      <div>
        <p className="text-[11px] text-muted-foreground mb-0.5">
          {t("chat.supplier")}{" "}
          {draft.unresolvedSupplier && <span className="text-warning-soft-foreground">{t("chat.notMatched")}</span>}
        </p>
        <Select value={supplierId ? String(supplierId) : ""} onValueChange={(v) => setSupplierId(Number(v))}>
          <SelectTrigger className="h-7 text-xs" aria-label={t("chat.supplier")} data-testid="select-supplier">
            <SelectValue placeholder={draft.supplierRaw || t("chat.pickSupplier")} />
          </SelectTrigger>
          <SelectContent>
            {draft.allSuppliers.map((s) => (
              <SelectItem key={s.id} value={String(s.id)}>
                {s.name} {s.code ? `(${s.code})` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

function PoNumberSection({
  poNumber,
  setPoNumber,
}: {
  poNumber: string;
  setPoNumber: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <label className="block">
      <span className="block text-[11px] text-muted-foreground mb-0.5">{t("chat.poNumber")}</span>
      <Input
        value={poNumber}
        onChange={(e) => setPoNumber(e.target.value)}
        className="h-7 text-xs"
        placeholder={t("chat.po2024001")}
        data-testid="input-po-number"
      />
    </label>
  );
}
