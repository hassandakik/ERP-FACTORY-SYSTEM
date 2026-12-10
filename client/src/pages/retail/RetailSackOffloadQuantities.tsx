import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Sack, Choice, Variant } from "./retailSackOffloadSelection";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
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
        <p className="text-sm">Fully offloaded. Original sack history is preserved.</p>
      ) : (
        <>
          {choice.mode === "all" ? (
            <p className="text-sm">
              All remaining receiving pieces in this sack will move, regardless of inventory filters.
            </p>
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
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Input
          className="max-w-xs"
          placeholder="Find item or barcode"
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
          Fill all quantities
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => setChoice({ mode: "partial", quantities: {} })}
        >
          Clear quantities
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
          Previous
        </Button>
        <span>
          Page {visiblePage + 1} of {lastPage + 1}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={visiblePage === lastPage}
          onClick={() => setPage(visiblePage + 1)}
        >
          Next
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
  return (
    <div className="overflow-x-auto">
      <MobileCardsTable className="w-full text-left text-sm">
        <thead>
          <tr className="border-b">
            <th className="p-2">Item</th>
            <th>Receiving</th>
            <th>Original remaining cost</th>
            <th>Move quantity</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((v) => (
            <tr className="border-b" key={v.variantId}>
              <td className="p-2">
                {v.name}
                <span className="block text-xs text-muted-foreground">
                  {v.color} / {v.size} · {v.barcode}
                </span>
              </td>
              <td>{v.quantity}</td>
              <td>USD {v.value}</td>
              <td>
                <Input
                  aria-label={`Move quantity for ${v.name}`}
                  className="w-24"
                  inputMode="numeric"
                  disabled={disabled}
                  value={choice.quantities[v.variantId] ?? ""}
                  placeholder="0"
                  onChange={(e) =>
                    setChoice({ ...choice, quantities: { ...choice.quantities, [v.variantId]: e.target.value } })
                  }
                />
              </td>
            </tr>
          ))}
        </tbody>
      </MobileCardsTable>
    </div>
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
  return (
    <div className="flex flex-wrap justify-between gap-2">
      <div>
        <h4 className="font-semibold">{sack.sackReference}</h4>
        <p className="text-sm text-muted-foreground">
          From {locationName(sack.sourceLocationId)} · {sack.remainingQuantity.toLocaleString()} receiving pieces · USD{" "}
          {sack.remainingValue}
        </p>
        <p className="text-xs text-muted-foreground">
          Already offloaded: {sack.priorQuantity.toLocaleString()} / {sack.originalQuantity.toLocaleString()}
          {sack.destinationLocationId ? ` · Main: ${locationName(sack.destinationLocationId)}` : ""}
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
            Offload all
          </Button>
          <Button
            size="sm"
            variant={choice.mode === "partial" ? "default" : "outline"}
            disabled={disabled}
            onClick={() => setChoice({ mode: "partial", quantities: {} })}
          >
            Partial
          </Button>
        </div>
      )}
    </div>
  );
}
