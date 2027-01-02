import { StopRowActivation } from "@/components/StopRowActivation";
import { positionKey } from "./mhdAccountSync";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { MhdFloatingSales } from "./MhdFloatingSales";
import { ChevronDown, X } from "lucide-react";
import { formatQuantity } from "@/lib/format";
import { formatDateTime } from "@/lib/format/dates";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { navigateQuantity, WHOLE_NUMBER_INPUT } from "./quantityNavigation";
import { MhdReview } from "./MhdReview";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { MhdSales } from "./MhdSales";
import { suggestion } from "./mhdOrder";
import { memo, createContext, useContext, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { MhdRow } from "./MhdCoverage";
import { draftTotals, newDraft, type Draft } from "./mhdDraftStorage";
import { useMhdDraft } from "./useMhdDraft";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryText, locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

const PositionKey = createContext("");
const Coverage = createContext<number | null>(null);
const Editor = createContext<ReturnType<typeof useMhdDraft> | null>(null);
export function useDraftColumn() {
  return useContext(Coverage) !== null;
}
export function DraftHeader() {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return useDraftColumn() ? (
    <th className="sticky end-0 z-10 bg-muted px-3 text-end whitespace-nowrap">
      {t("location-inventory.proformaQty")}
    </th>
  ) : null;
}
export function DraftCell({ row }: { row?: MhdRow }) {
  const editor = useContext(Editor);

  if (!editor) return null;
  if (!row) return <td />;
  return <Quantity row={row} value={editor.draft.lines[row.stockItemId]?.qty} update={editor.quantity} />;
}
const Quantity = memo(function Quantity({
  row,
  value,
  update,
}: {
  row: MhdRow;
  value: number | undefined;
  update: (row: MhdRow, qty: number) => void;
}) {
  const { tNode } = useModuleTranslation(locationInventoryCatalog);
  const target = useContext(Coverage) ?? 0;
  const view = useContext(MhdSales);
  const offer = view && target ? suggestion(view, row.stockItemId, target) : null;
  const positionKey = useContext(PositionKey);
  const [focused, setFocused] = useState(false);
  const showSales = focused && !!view?.data;
  const selected = !!value;
  return (
    <td
      data-mhd-selected={selected}
      className={"sticky end-0 px-3 py-1 text-end " + (selected ? "bg-success-soft" : "bg-background")}
    >
      <input
        aria-haspopup="dialog"
        aria-expanded={showSales}
        {...WHOLE_NUMBER_INPUT}
        className="w-24 rounded-md border bg-background px-2 py-1.5 text-end tabular-nums focus:ring-2 focus:ring-primary"
        aria-label={locationInventoryText("location-inventory.proformaQuantityForStockitemname", {
          stockItemName: row.stockItemName,
        })}
        data-mhd-qty={row.stockItemId}
        placeholder="0"
        value={value ?? ""}
        onFocus={(e) => {
          e.currentTarget.select();
          setFocused(true);
        }}
        onBlur={() => setFocused(false)}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") setFocused(false);
          navigateQuantity(e);
        }}
        onChange={(e) => {
          const raw = e.target.value;
          if (!/^\d{0,9}$/.test(raw)) return;
          update(row, Number(raw));
        }}
      />
      {showSales && (
        <StopRowActivation>
          <MhdFloatingSales storageKey={positionKey} view={view} id={row.stockItemId} name={row.stockItemName} />
        </StopRowActivation>
      )}
      {target > 0 && (
        <div>
          {offer?.qty ? (
            <button
              className="text-xs underline"
              onClick={(e) => {
                e.stopPropagation();
                update(row, offer.qty);
              }}
            >
              {tNode("location-inventory.apply", { qty: offer.qty })}
            </button>
          ) : (
            (offer?.qty ?? "—")
          )}
        </div>
      )}
    </td>
  );
});
function SelectedLines() {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const editor = useContext(Editor);
  if (!editor) return null;
  const lines = Object.values(editor.draft.lines);
  return (
    <div className="flex-1 overflow-auto">
      {lines.length ? (
        <MobileCardsTable mobileLayout="scroll" className="w-full text-sm">
          <thead>
            <tr>
              <th className="text-start p-2">{t("location-inventory.selectedItems")}</th>
              <DraftHeader />
            </tr>
          </thead>
          <tbody>
            {lines.map((row) => (
              <tr key={row.stockItemId} className="border-t">
                <td className="p-2">
                  {row.stockItemCode} · {row.stockItemName}
                </td>
                <DraftCell row={row} />
              </tr>
            ))}
          </tbody>
        </MobileCardsTable>
      ) : (
        <p className="p-4">{t("location-inventory.enterQuantitiesInInventory")}</p>
      )}
    </div>
  );
}
export function MhdDraftEditor({ scope, children }: { scope: string; children: ReactNode }) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  const editor = useMhdDraft(scope);
  const { draft, list, edit, save, open, status } = editor;
  const [selected, setSelected] = useState(false);
  const [review, setReview] = useState(false);
  const [target, setTarget] = useState(60);
  const [offers, setOffers] = useState(false);
  const totals = draftTotals(draft);
  function renderDraftFields() {
    return (
      <div className="flex flex-wrap gap-2 items-center px-3 py-1 border-b text-xs">
        <input
          className="h-8 w-40 bg-background border rounded px-2"
          aria-label={t("location-inventory.draftName")}
          maxLength={100}
          placeholder={t("location-inventory.proformaName")}
          value={draft.name}
          onChange={(e) => edit({ ...draft, name: e.target.value })}
        />
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setReview(false);
            setSelected(false);
            void open(newDraft());
          }}
        >
          {t("location-inventory.new")}
        </Button>
        <OpenDraftSelect
          list={list}
          open={open}
          remove={async (target) => {
            if ((await editor.remove(target)) && target.id === draft.id) {
              setSelected(false);
              setReview(false);
            }
          }}
        />
        <Button
          size="sm"
          variant={selected ? "default" : "outline"}
          aria-pressed={selected}
          onClick={() => {
            setReview(false);
            setSelected(!selected);
          }}
        >
          {selected ? t("location-inventory.backToInventory") : t("location-inventory.selectedOnly")}
        </Button>
        {!review && (
          <label>
            <input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} />{" "}
            {t("location-inventory.suggestions")}
          </label>
        )}
        {!review && offers && (
          <label>
            {t("location-inventory.targetDays")}{" "}
            <input
              type="number"
              min={1}
              max={365}
              className="border rounded p-1 bg-background w-16"
              value={target || ""}
              onChange={(e) => setTarget(Number(e.target.value))}
            />
          </label>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setSelected(false);
            setReview(!review);
          }}
        >
          {review ? t("location-inventory.closeReview") : t("location-inventory.reviewProforma")}
        </Button>
      </div>
    );
  }
  return (
    <Coverage.Provider value={offers ? target : 0}>
      <PositionKey.Provider value={positionKey(scope)}>
        <Editor.Provider value={editor}>
          {renderDraftFields()}
          {review && <MhdReview editor={editor} scope={scope} />}
          <div hidden={selected || review} className={selected || review ? "hidden" : "contents"}>
            {children}
          </div>
          {selected && <SelectedLines />}
          <div className="flex flex-wrap items-center gap-3 px-3 py-2 border-t bg-background text-xs tabular-nums">
            <strong>
              {tNode("location-inventory.itemsBales", {
                items: totals.items,
                bales: formatQuantity(totals.bales),
                value: !review && ` ${t("location-inventory.kg", { kg: formatQuantity(totals.kg) })}`,
              })}
            </strong>
            {!review && !!totals.unknown && (
              <span>{tNode("location-inventory.weightUnknownForBales", { unknown: totals.unknown })}</span>
            )}
            <span role="status" className="ms-auto">
              <span>{status}</span> · <span>{editor.syncStatus}</span>
            </span>
            <Button size="sm" onClick={() => void save()}>
              {t("location-inventory.save")}
            </Button>
          </div>
        </Editor.Provider>
      </PositionKey.Provider>
    </Coverage.Provider>
  );
}

function OpenDraftSelect({
  list,
  open,
  remove,
}: {
  list: Draft[];
  open: (next: Draft) => Promise<void>;
  remove: (target: Draft) => Promise<void>;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const [visible, setVisible] = useState(false);
  const [target, setTarget] = useState<Draft | null>(null);
  const label = (d: Draft) => (d.name.trim() || t("location-inventory.proforma")) + " · " + formatDateTime(d.updated);
  const prompt = (d: Draft) => t("location-inventory.deleteDraft", { name: label(d) });
  return (
    <>
      <Popover open={visible} onOpenChange={setVisible}>
        <PopoverTrigger asChild>
          <Button type="button" size="sm" variant="outline" disabled={!list.length}>
            {t("location-inventory.openDraft2", { count: String(list.length) })}
            <ChevronDown className="size-4" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="max-h-[50vh] w-80 max-w-[94vw] overflow-auto p-1">
          {list.map((d) => (
            <div className="flex items-center" key={d.id}>
              <button
                type="button"
                className="flex-1 min-w-0 text-start break-words p-2 text-sm hover:bg-muted"
                onClick={() => {
                  setVisible(false);
                  void open(d);
                }}
              >
                {label(d)}
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-destructive"
                aria-label={prompt(d)}
                onClick={() => {
                  setVisible(false);
                  setTarget(d);
                }}
              >
                <X className="size-4" />
              </Button>
            </div>
          ))}
        </PopoverContent>
      </Popover>
      {target && (
        <DeleteConfirmDialog
          open
          title={prompt(target)}
          onOpenChange={(v) => {
            if (!v) setTarget(null);
          }}
          onConfirm={() => {
            void remove(target);
            setTarget(null);
          }}
        />
      )}
    </>
  );
}
