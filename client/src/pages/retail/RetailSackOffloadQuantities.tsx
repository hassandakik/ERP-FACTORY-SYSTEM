import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import type { Sack, Choice, Variant } from "./retailSackOffloadSelection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
export function SackOffloadSelection({
  sack,
  choice,
  setChoice,
  disabled,
  locationName,
}: {
  sack: Sack;
  choice: Choice;
  setChoice: (value: Choice) => void;
  disabled: boolean;
  locationName: (id: number) => string;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const matches = sack.variants.filter((v) =>
    [v.name, v.category, v.color, v.size, v.barcode].some((s) => s.toLowerCase().includes(search.trim().toLowerCase()))
  );
  const lastPage = Math.max(0, Math.ceil(matches.length / 50) - 1),
    visiblePage = Math.min(page, lastPage);
  function searchChanged(value: string) {
    setSearch(value);
    setPage(0);
  }
  return (
    <section className="space-y-2 rounded-lg border p-3">
      <SelectionHeader
        sack={sack}
        choice={choice}
        setChoice={setChoice}
        disabled={disabled}
        locationName={locationName}
      />
      {!sack.remainingQuantity ? (
        <p className="text-sm">{t("retail.retailSackOffloadQuantities.fullyOffloadedOriginalSackHistoryIs")}</p>
      ) : (
        <>
          {choice.mode === "all" ? (
            <p className="text-sm">{t("retail.retailSackOffloadQuantities.allRemainingReceivingPiecesInThis")}</p>
          ) : (
            <>
              <PartialQuantities
                sack={sack}
                choice={choice}
                setChoice={setChoice}
                disabled={disabled}
                search={search}
                setSearch={searchChanged}
                visiblePage={visiblePage}
                lastPage={lastPage}
                setPage={setPage}
                matches={matches}
              />
            </>
          )}
        </>
      )}
    </section>
  );
}

type PartialProps = {
  sack: Sack;
  choice: Choice;
  setChoice: (value: Choice) => void;
  disabled: boolean;
  search: string;
  setSearch: (value: string) => void;
  visiblePage: number;
  lastPage: number;
  setPage: (value: number) => void;
  matches: Variant[];
};
function PartialQuantities({
  sack,
  choice,
  setChoice,
  disabled,
  search,
  setSearch,
  visiblePage,
  lastPage,
  setPage,
  matches,
}: PartialProps) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Input
          className="max-w-xs"
          placeholder={t("retail.retailSackOffloadQuantities.findItemOrBarcode")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() =>
            setChoice({
              mode: "partial",
              quantities: Object.fromEntries(sack.variants.map((v) => [v.variantId, String(v.quantity)])),
            })
          }
        >
          {t("retail.retailSackOffloadQuantities.fillAllQuantities")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => setChoice({ mode: "partial", quantities: {} })}
        >
          {t("retail.retailSackOffloadQuantities.clearQuantities")}
        </Button>
      </div>
      <QuantityTable
        choice={choice}
        setChoice={setChoice}
        disabled={disabled}
        rows={matches.slice(visiblePage * 50, visiblePage * 50 + 50)}
      />
      <div className="flex items-center gap-2 text-sm">
        <Button size="sm" variant="outline" disabled={!visiblePage} onClick={() => setPage(visiblePage - 1)}>
          {t("retail.retailSackOffloadQuantities.previous")}
        </Button>
        <span>
          {tNode("retail.retailSackOffloadQuantities.pageOf", { value: visiblePage + 1, value2: lastPage + 1 })}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={visiblePage === lastPage}
          onClick={() => setPage(visiblePage + 1)}
        >
          {t("retail.retailSackOffloadQuantities.next")}
        </Button>
      </div>
    </>
  );
}
function QuantityTable({
  rows,
  choice,
  setChoice,
  disabled,
}: Pick<PartialProps, "choice" | "setChoice" | "disabled"> & { rows: Variant[] }) {
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <DataTable
      columns={[
        {
          id: "item",
          header: t("retail.item"),
          cell: (v) => (
            <>
              {v.name}
              <span className="block text-xs text-muted-foreground">
                {v.color} / {v.size} · {v.barcode}
              </span>
            </>
          ),
        },
        { id: "receiving", header: t("retail.receiving"), cell: (v) => v.quantity },
        { id: "cost", header: t("retail.originalRemainingCost"), cell: (v) => `USD ${v.value}` },
        {
          id: "move",
          header: t("retail.moveQuantity"),
          cell: (v) => (
            <Input
              aria-label={t("retail.retailSackOffloadQuantities.moveQuantityFor", { name: v.name })}
              className="w-24"
              inputMode="numeric"
              disabled={disabled}
              value={choice.quantities[v.variantId] ?? ""}
              placeholder="0"
              onChange={(e) =>
                setChoice({ ...choice, quantities: { ...choice.quantities, [v.variantId]: e.target.value } })
              }
            />
          ),
        },
      ]}
      rows={rows}
      rowKey={(v) => v.variantId}
    />
  );
}

function SelectionHeader({
  sack,
  choice,
  setChoice,
  disabled,
  locationName,
}: {
  sack: Sack;
  choice: Choice;
  setChoice: (value: Choice) => void;
  disabled: boolean;
  locationName: (id: number) => string;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  return (
    <div className="flex flex-wrap justify-between gap-2">
      <div>
        <h4 className="font-semibold">{sack.sackReference}</h4>
        <p className="text-sm text-muted-foreground">
          {tNode("retail.retailSackOffloadQuantities.fromReceivingPiecesUsd", {
            locationName: locationName(sack.sourceLocationId),
            remainingQuantity: sack.remainingQuantity.toLocaleString(),
            remainingValue: sack.remainingValue,
          })}
        </p>
        <p className="text-xs text-muted-foreground">
          {tNode("retail.retailSackOffloadQuantities.alreadyOffloaded", {
            priorQuantity: sack.priorQuantity.toLocaleString(),
            originalQuantity: sack.originalQuantity.toLocaleString(),
          })}
          {sack.destinationLocationId
            ? ` ${t("retail.main", { locationName: locationName(sack.destinationLocationId) })}`
            : ""}
        </p>
      </div>
      {!!sack.remainingQuantity && (
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={choice.mode === "all" ? "default" : "outline"}
            disabled={disabled}
            onClick={() => setChoice({ mode: "all", quantities: {} })}
          >
            {t("retail.retailSackOffloadQuantities.offloadAll")}
          </Button>
          <Button
            size="sm"
            variant={choice.mode === "partial" ? "default" : "outline"}
            disabled={disabled}
            onClick={() => setChoice({ mode: "partial", quantities: {} })}
          >
            {t("retail.retailSackOffloadQuantities.partial")}
          </Button>
        </div>
      )}
    </div>
  );
}
