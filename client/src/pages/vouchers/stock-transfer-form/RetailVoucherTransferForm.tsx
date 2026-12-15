/**
 * Retail-company stock transfer inside Vouchers.
 *
 * Retail variants live in retailVariantInventory, not the ordinary ERP
 * stockItems/inventory tables. Never submit a retail variant to the legacy
 * voucher stock-transfer endpoint: the IDs are unrelated.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { invalidateCompanyApiFamily } from "@/lib/frontendDataArchitecture";
import { lookupRetailBarcode, makeKey, readJson, scanBeep, type RetailPosItem } from "@/pages/pos/retailPosTypes";
import { useRetailBarcodeScanner } from "@/pages/pos/useRetailBarcodeScanner";
import { RetailTransferLocationSelects, type TransferLine, type Location } from "./RetailTransferLocationSelects";
import { RetailTransferLinesCard, availableQty } from "./RetailTransferLinesCard";
import { API } from "@/lib/api/endpoints";

type Toast = ReturnType<typeof useToast>["toast"];
type ToastInput = Parameters<Toast>[0];

async function scanOneBarcode(
  barcode: string,
  sourceId: number,
  handlers: { addItem: (item: RetailPosItem) => void; toast: Toast; setSearch: (value: string) => void }
) {
  const { addItem, toast, setSearch } = handlers;
  try {
    const result = await lookupRetailBarcode(barcode, sourceId);
    if (result.kind === "unknown") {
      scanBeep(false);
      toast({ title: "Barcode not found", description: barcode, variant: "destructive" });
    } else if (result.kind === "inactive") {
      scanBeep(false);
      toast({ title: "This variant is archived", description: barcode, variant: "destructive" });
    } else {
      addItem(result.item);
      scanBeep(availableQty(result.item) >= 1);
      setSearch("");
    }
  } catch (error) {
    scanBeep(false);
    toast({
      title: "Couldn't scan the item",
      description: error instanceof Error ? error.message : "Try again.",
      variant: "destructive",
    });
  }
}

function transferValidationError(
  sourceId: number | null,
  destinationId: number | null,
  lines: TransferLine[]
): ToastInput | null {
  if (!sourceId || !destinationId || sourceId === destinationId) {
    return { title: "Select two different locations", variant: "destructive" };
  }
  if (!lines.length) {
    return { title: "Add at least one item to transfer", variant: "destructive" };
  }
  const invalid = lines.find(
    (line) => !Number.isInteger(line.quantity) || line.quantity <= 0 || line.quantity > availableQty(line.item)
  );
  if (invalid) {
    return {
      title: "Check the transfer quantities",
      description: `${invalid.item.name} has ${availableQty(invalid.item)} available at source.`,
      variant: "destructive",
    };
  }
  return null;
}

function refreshRetailTransferQueries(companyId: number | undefined) {
  return Promise.all([
    invalidateCompanyApiFamily(queryClient, API.daybook.root.path, companyId),
    invalidateCompanyApiFamily(queryClient, API.vouchers.root.path, companyId),
    queryClient.invalidateQueries({ queryKey: ["retail-voucher-transfer-items"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-pos-items"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-products"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-catalog-facets"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-transfer-options"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-variant-movements"] }),
  ]);
}

export function RetailVoucherTransferForm({ isPOS = false }: { isPOS?: boolean }) {
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const [sourceId, setSourceId] = useState<number | null>(null);
  const [destinationId, setDestinationId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<TransferLine[]>([]);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const transferKey = useRef(makeKey("retail-voucher-transfer"));
  const scanInput = useRef<HTMLInputElement>(null);
  const scanInFlight = useRef(false);
  const pendingBarcodes = useRef<string[]>([]);

  const { data: locations = [], isLoading: locationsLoading } = useQuery<Location[]>({
    queryKey: [API.locations.list.path, selectedCompany?.id],
    queryFn: () => readJson<Location[]>(API.locations.list.path),
  });

  useEffect(() => {
    if (sourceId || !locations.length) return;
    const preferred = locations.find((loc) => loc.id === selectedCompany?.assignedLocationId);
    setSourceId((preferred ?? locations[0]).id);
  }, [sourceId, locations, selectedCompany?.assignedLocationId]);

  const {
    data: items = [],
    isFetching: itemsLoading,
    isError: itemsError,
  } = useQuery<RetailPosItem[]>({
    queryKey: ["retail-voucher-transfer-items", selectedCompany?.id, sourceId, search.trim()],
    queryFn: () =>
      readJson<RetailPosItem[]>(
        `/api/pos/retail/items?locationId=${sourceId}&search=${encodeURIComponent(search.trim())}&limit=100`
      ),
    enabled: Boolean(sourceId) && !isPOS,
    staleTime: 10_000,
  });

  const addedQty = useMemo(() => lines.reduce((sum, line) => sum + line.quantity, 0), [lines]);
  const retailSummary = `${lines.length} items · ${addedQty} qty`;

  const addItem = useCallback(
    (item: RetailPosItem) => {
      if (!sourceId) {
        toast({ title: "Choose a source location first", variant: "destructive" });
        return;
      }
      const stock = availableQty(item);
      if (stock < 1) {
        toast({ title: "Out of stock at the selected source", description: item.name, variant: "destructive" });
        return;
      }
      setLines((current) => {
        const existing = current.find((line) => line.item.variantId === item.variantId);
        if (existing && existing.quantity + 1 > stock) return current;
        if (!existing) {
          return [...current, { item, quantity: 1, requestKey: makeKey("retail-voucher-transfer") }];
        }
        return current.map((line) =>
          line.item.variantId === item.variantId
            ? { ...line, item, quantity: line.quantity + 1, requestKey: makeKey("retail-voucher-transfer") }
            : line
        );
      });
    },
    [sourceId, toast]
  );

  const handleScan = useCallback(
    async (raw: string) => {
      const barcode = raw.trim();
      if (!barcode || !sourceId || saving) return;
      // Queue quick back-to-back scans instead of silently dropping a second
      // barcode while the first request is still in flight.
      pendingBarcodes.current.push(barcode);
      if (scanInFlight.current) return;
      scanInFlight.current = true;
      setScanning(true);
      try {
        while (pendingBarcodes.current.length) {
          const nextBarcode = pendingBarcodes.current.shift();
          if (nextBarcode === undefined) break;
          await scanOneBarcode(nextBarcode, sourceId, { addItem, toast, setSearch });
        }
      } finally {
        scanInFlight.current = false;
        setScanning(false);
        scanInput.current?.focus();
      }
    },
    [sourceId, saving, addItem, toast]
  );
  // Hardware scanners enter a code followed by Enter. Captures scans even
  // when focus is outside the search input; the search input handles its own Enter.
  useRetailBarcodeScanner((barcode) => void handleScan(barcode));

  const changeQuantity = (variantId: number, value: number) => {
    setLines((current) =>
      current.map((line) =>
        line.item.variantId === variantId
          ? {
              ...line,
              quantity: Number.isFinite(value) ? value : 0,
              requestKey: makeKey("retail-voucher-transfer"),
            }
          : line
      )
    );
  };

  const save = async () => {
    if (saving || isPOS) return;
    const validationError = transferValidationError(sourceId, destinationId, lines);
    if (validationError) {
      toast(validationError);
      return;
    }
    setSaving(true);
    try {
      const response = await apiRequest("POST", "/api/pos/retail/transfers", {
        idempotencyKey: transferKey.current,
        fromLocationId: sourceId,
        toLocationId: destinationId,
        notes: notes.trim() || undefined,
        items: lines.map((line) => ({ variantId: line.item.variantId, quantity: line.quantity })),
      });
      const result = (await response.json()) as { operationId: number };
      transferKey.current = makeKey("retail-voucher-transfer");
      setLines([]);
      setNotes("");
      toast({
        title: "Transfer saved",
        description: "RETAIL-TRANSFER-" + result.operationId + " · " + lines.length + " items",
      });
    } catch (error) {
      toast({
        title: "Transfer not saved",
        description: error instanceof Error ? error.message : "Please review the transfer and retry.",
        variant: "destructive",
      });
    } finally {
      await refreshRetailTransferQueries(selectedCompany?.id);
      setSaving(false);
      scanInput.current?.focus();
    }
  };

  return (
    <div className="space-y-4" data-testid="retail-voucher-transfer">
      <RetailTransferLocationSelects
        sourceId={sourceId}
        setSourceId={setSourceId}
        setLines={setLines}
        setSearch={setSearch}
        saving={saving}
        scanning={scanning}
        locations={locations}
        destinationId={destinationId}
        setDestinationId={setDestinationId}
      />
      {isPOS ? (
        <Card className="p-5 text-sm text-muted-foreground">
          Retail stock transfers require an authorized non-POS user.
        </Card>
      ) : (
        <RetailTransferLinesCard
          lines={lines}
          changeQuantity={changeQuantity}
          saving={saving}
          setLines={setLines}
          addedQty={addedQty}
          notes={notes}
          setNotes={setNotes}
          sourceId={sourceId}
          destinationId={destinationId}
          save={save}
          retailSummary={retailSummary}
          locations={locations}
          handleScan={handleScan}
          search={search}
          scanInput={scanInput}
          setSearch={setSearch}
          locationsLoading={locationsLoading}
          itemsLoading={itemsLoading}
          items={items}
          itemsError={itemsError}
          addItem={addItem}
          scanning={scanning}
        />
      )}
    </div>
  );
}
