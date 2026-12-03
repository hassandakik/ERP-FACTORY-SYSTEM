import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Trash2, Plus, Package } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { invalidateCompanyApiFamily } from "@/lib/frontendDataArchitecture";
import { readJson, type RetailPosItem } from "@/pages/pos/retailPosTypes";
import { useToast } from "@/hooks/use-toast";

interface TransferItem {
  variantId: number;
  quantity: number;
  name: string;
  code: string;
  barcode: string;
  color: string;
  size: string;
  imageUrls: string[];
}
export interface RetailTransferDocument {
  id: number;
  voucherNumber: string;
  voucherDate: string;
  fromLocationId: number;
  toLocationId: number;
  fromLocationName: string;
  toLocationName: string;
  notes: string;
  status: string;
  revision: number;
  canEditItems: boolean;
  items: TransferItem[];
}

export function RetailTransferVoucherDialog({
  companyId,
  transferId,
  initiallyEditing,
  canEdit,
  onClose,
}: {
  companyId: number;
  transferId: number;
  initiallyEditing: boolean;
  canEdit: boolean;
  onClose: () => void;
}) {
  const url = "/api/daybook/retail-transfers/" + transferId;
  const { toast } = useToast();
  const [editing, setEditing] = useState(initiallyEditing && canEdit);
  const [lines, setLines] = useState<TransferItem[]>([]);
  const [notes, setNotes] = useState("");
  const [revision, setRevision] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["/api/daybook", companyId, "retail-transfer-detail", transferId],
    queryFn: () => readJson<RetailTransferDocument>(url),
    staleTime: 0,
  });
  useEffect(() => {
    if (data && revision === null) {
      setLines(data.items);
      setNotes(data.notes);
      setRevision(data.revision);
    }
  }, [data, revision]);
  const canChangeItems = editing && !!data?.canEditItems;
  const { data: choices = [], isFetching: searching } = useQuery({
    queryKey: ["retail-transfer-edit-items", companyId, data?.fromLocationId, search.trim()],
    queryFn: () =>
      readJson<RetailPosItem[]>(
        "/api/pos/retail/items?locationId=" +
          data!.fromLocationId +
          "&search=" +
          encodeURIComponent(search.trim()) +
          "&limit=40"
      ),
    enabled: canChangeItems && search.trim().length > 0,
  });
  const save = useMutation({
    mutationFn: async () => {
      if (!canEdit || revision === null) throw new Error("This transfer is read-only");
      if (!lines.length || lines.some((line) => !Number.isFinite(line.quantity) || line.quantity <= 0)) {
        throw new Error("Enter valid quantities and retain at least one item");
      }
      return (
        await apiRequest("PATCH", url, {
          expectedRevision: revision,
          notes,
          items: lines.map(({ variantId, quantity }) => ({ variantId, quantity })),
        })
      ).json() as Promise<RetailTransferDocument>;
    },
    onSuccess: async (updated) => {
      queryClient.setQueryData(["/api/daybook", companyId, "retail-transfer-detail", transferId], updated);
      setLines(updated.items);
      setNotes(updated.notes);
      setRevision(updated.revision);
      setEditing(false);
      toast({ title: "Stock transfer updated" });
      await Promise.all([
        invalidateCompanyApiFamily(queryClient, "/api/daybook", companyId),
        invalidateCompanyApiFamily(queryClient, "/api/vouchers", companyId),
        ...[
          "/api/net-position",
          "retail-pos-items",
          "retail-products",
          "retail-catalog-facets",
          "retail-voucher-transfer-items",
          "retail-transfer-options",
          "retail-variant-movements",
          "retail-transfer-edit-items",
        ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      ]);
    },
    onError: (err: Error) =>
      toast({ title: "Transfer update refused", description: err.message, variant: "destructive" }),
  });
  const items = editing ? lines : (data?.items ?? []);
  function resetEdit() {
    if (!data) return;
    setLines(data.items);
    setNotes(data.notes);
    setRevision(data.revision);
    setSearch("");
    setEditing(false);
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
    >
      <DialogContent className="w-[95vw] max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit stock transfer" : "Stock transfer details"}</DialogTitle>
          <DialogDescription>
            {data?.voucherNumber ?? "RETAIL-TRANSFER-" + transferId} · {data?.voucherDate}
          </DialogDescription>
        </DialogHeader>
        {isLoading && <p className="text-sm text-muted-foreground">Loading transfer…</p>}
        {error && (
          <div className="space-y-2">
            <p role="alert">{error instanceof Error ? error.message : "Unable to load transfer"}</p>
            <Button variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        )}
        {data && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-lg border p-3 text-sm">
              <div>
                <p className="text-muted-foreground">From</p>
                <p className="font-semibold">{data.fromLocationName}</p>
              </div>
              <div>
                <p className="text-muted-foreground">To</p>
                <p className="font-semibold">{data.toLocationName}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Status</p>
                <p className="font-semibold">
                  {data.status === "otw" ? "In transit" : data.status === "received" ? "Received" : data.status}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Total units</p>
                <p className="font-semibold">{items.reduce((sum, line) => sum + line.quantity, 0)}</p>
              </div>
            </div>
            {editing && !data.canEditItems && (
              <p className="text-sm text-muted-foreground">
                Dispatched transfers retain their original shipment quantities. Notes can be edited.
              </p>
            )}
            <div className="divide-y rounded-lg border">
              {items.map((item) => (
                <div key={item.variantId} className="flex items-center gap-3 p-3">
                  {item.imageUrls[0] ? (
                    <img src={item.imageUrls[0]} alt="" className="h-12 w-12 shrink-0 rounded object-cover" />
                  ) : (
                    <Package className="h-12 w-12 shrink-0 rounded bg-muted p-2 text-muted-foreground" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="break-words font-medium text-sm">{item.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {[item.code, item.color, item.size, item.barcode].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  {canChangeItems ? (
                    <>
                      <Input
                        aria-label={"Quantity for " + item.name + " " + item.barcode}
                        type="number"
                        min="0.000001"
                        step="any"
                        className="w-20 sm:w-24"
                        value={item.quantity || ""}
                        disabled={save.isPending}
                        onChange={(e) =>
                          setLines((current) =>
                            current.map((line) =>
                              line.variantId === item.variantId ? { ...line, quantity: Number(e.target.value) } : line
                            )
                          )
                        }
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={save.isPending}
                        aria-label={"Remove " + item.name}
                        onClick={() =>
                          setLines((current) => current.filter((line) => line.variantId !== item.variantId))
                        }
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </>
                  ) : (
                    <span className="font-mono text-sm">{item.quantity} qty</span>
                  )}
                </div>
              ))}
            </div>
            {canChangeItems && (
              <>
                <Input
                  aria-label="Search items at the source location"
                  placeholder="Search item or barcode at source location…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  disabled={save.isPending}
                />
                {searching && <p className="text-xs text-muted-foreground">Searching…</p>}
                {search.trim() &&
                  choices
                    .filter((item) => !lines.some((line) => line.variantId === item.variantId) && item.quantity > 0)
                    .map((item) => (
                      <Button
                        key={item.variantId}
                        className="w-full justify-start whitespace-normal h-auto py-2 text-left"
                        variant="outline"
                        disabled={save.isPending}
                        onClick={() => {
                          setLines((current) =>
                            current.some((line) => line.variantId === item.variantId)
                              ? current
                              : [...current, { ...item, quantity: 1 }]
                          );
                          setSearch("");
                        }}
                      >
                        <Plus className="h-4 w-4 mr-2 shrink-0" />
                        {item.name} · {item.color} · {item.size} · {item.barcode}
                      </Button>
                    ))}
              </>
            )}
            <div>
              <p className="text-sm font-medium mb-1">Notes</p>
              {editing ? (
                <Textarea
                  aria-label="Transfer notes"
                  value={notes}
                  maxLength={2000}
                  onChange={(e) => setNotes(e.target.value)}
                  disabled={save.isPending}
                />
              ) : (
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">{data.notes || "No notes"}</p>
              )}
            </div>
            {canEdit && (
              <div className="flex justify-end gap-2">
                {editing ? (
                  <>
                    <Button variant="outline" disabled={save.isPending} onClick={resetEdit}>
                      Cancel
                    </Button>
                    <Button
                      disabled={save.isPending || !lines.length || revision === null}
                      onClick={() => save.mutate()}
                    >
                      Save changes
                    </Button>
                  </>
                ) : (
                  <Button
                    onClick={() => {
                      setLines(data.items);
                      setNotes(data.notes);
                      setRevision(data.revision);
                      setEditing(true);
                    }}
                  >
                    Edit transfer
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
