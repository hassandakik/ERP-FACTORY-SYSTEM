import { useState } from "react";
import { format } from "date-fns";
import { CheckCircle2, Loader2, MessageCircle, XCircle } from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { getErrorDetails } from "@shared/errorUtils";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { useStockTransferOrderModel } from "./useStockTransferOrderModel";
import { StockTransferOrderApprovalRequestPanel } from "./StockTransferOrderApprovalRequestPanel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";

type Model = ReturnType<typeof useStockTransferOrderModel>;
type Group = { id: number; name: string; chatId: string };
type Settings = { groups: Group[]; connected: boolean };
type SendResult = {
  ok: boolean;
  sent: number;
  failed: number;
  results: { groupId: number; name: string; success: boolean; error?: string }[];
};

export function SendStockTransferWhatsAppDialog({
  model,
  open,
  onOpenChange,
}: {
  model: Model;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, tNode } = useModuleTranslation(stockTransferOrderCatalog);
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const [selectedGroupIds, setSelectedGroupIds] = useState<number[]>([]);
  const [result, setResult] = useState<SendResult | null>(null);
  const [mode, setMode] = useState<"manual" | "approval">("manual");
  const url = "/api/stock-transfer-order/whatsapp-groups";
  const groupsQuery = useQuery<Settings>({
    queryKey: [url, selectedCompany?.id],
    queryFn: async () => (await apiRequest("GET", url)).json(),
    enabled: open && !!selectedCompany?.id,
  });
  const send = useMutation({
    mutationFn: async () => {
      const destination = model.locations.find((x) => x.id === model.destinationLocationId);
      if (!destination) throw new Error(t("stock-transfer-order.chooseADestinationFirst"));
      const response = await apiRequest("POST", "/api/stock-transfer-order/send-whatsapp", {
        groupIds: selectedGroupIds,
        transferDate: format(model.transferDate, "yyyy-MM-dd"),
        destination: destination.name,
        items: model.orderItems.map((x) => ({
          stockItemName: x.stockItemName,
          sourceLocationName: x.sourceLocationName,
          quantity: x.quantity,
        })),
      });
      return response.json() as Promise<SendResult>;
    },
    onSuccess: (data) => {
      setResult(data);
      toast({
        title:
          data.failed === 0
            ? t("stock-transfer-order.transferExportSent")
            : t("stock-transfer-order.whatsappDeliveryIncomplete"),
        description: t("stock-transfer-order.sentToSentGroupS", { sent: data.sent, failed: data.failed }),
        variant: data.failed === 0 ? "default" : "destructive",
      });
    },
    onError: (error) =>
      toast({
        title: t("stock-transfer-order.whatsappSendFailed"),
        description: getErrorDetails(error).message,
        variant: "destructive",
      }),
  });

  function setOpen(next: boolean) {
    if (send.isPending) return;
    if (next) {
      setSelectedGroupIds([]);
      setResult(null);
      setMode("manual");
    }
    onOpenChange(next);
  }

  function toggle(id: number, checked: boolean) {
    setResult(null);
    setSelectedGroupIds((previous) =>
      checked
        ? previous.includes(id) || previous.length >= 2
          ? previous
          : [...previous, id]
        : previous.filter((x) => x !== id)
    );
  }
  const renderCheckCircle2 = () => (
    <div className="space-y-3">
      {!groupsQuery.data?.connected && !groupsQuery.isLoading && (
        <p className="text-sm text-warning-soft-foreground">{t("stock-transfer-order.theMainWhatsappInstance")}</p>
      )}
      {groupsQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">{t("stock-transfer-order.loadingSavedGroups")}</p>
      ) : groupsQuery.isError ? (
        <p className="text-sm text-destructive">{t("stock-transfer-order.unableToLoadSaved")}</p>
      ) : groupsQuery.data?.groups.length ? (
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {groupsQuery.data.groups.map((group) => (
            <label key={group.id} className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-3">
              <Checkbox
                checked={selectedGroupIds.includes(group.id)}
                disabled={send.isPending || (selectedGroupIds.length === 2 && !selectedGroupIds.includes(group.id))}
                onCheckedChange={(checked) => toggle(group.id, checked === true)}
                data-testid={"transfer-wa-checkbox-" + group.id}
              />
              <GroupLabel group={group} />
            </label>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t("stock-transfer-order.noGroupsConfiguredFor")}</p>
      )}
      <div className="text-xs text-muted-foreground">
        {tNode("stock-transfer-order.selectedOf2Maximum", { count: selectedGroupIds.length })}
      </div>
      {result && <SendResults result={result} />}
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-xl" data-testid="stock-transfer-wa-dialog">
        <SendDialogHeader mode={mode} />
        <div className="flex gap-2 border-b pb-3">
          <Button
            size="sm"
            variant={mode === "manual" ? "default" : "outline"}
            disabled={send.isPending}
            onClick={() => setMode("manual")}
            data-testid="sto-wa-tab-manual"
          >
            {t("stock-transfer-order.sendExcel")}
          </Button>
          <Button
            size="sm"
            variant={mode === "approval" ? "default" : "outline"}
            disabled={send.isPending}
            onClick={() => setMode("approval")}
            data-testid="sto-wa-tab-request-approval"
          >
            {t("stock-transfer-order.requestApproval")}
          </Button>
        </div>
        {mode === "approval" ? (
          <>
            <div className="max-h-[65vh] overflow-y-auto pe-1 max-sm:max-h-none max-sm:overflow-visible">
              <StockTransferOrderApprovalRequestPanel model={model} open={open} />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                {t("stock-transfer-order.close")}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            {renderCheckCircle2()}
            <DialogFooter>
              <Button variant="outline" disabled={send.isPending} onClick={() => setOpen(false)}>
                {t("stock-transfer-order.close")}
              </Button>
              <Button
                disabled={
                  send.isPending ||
                  !!result ||
                  selectedGroupIds.length < 1 ||
                  !groupsQuery.data?.connected ||
                  model.orderItems.length === 0 ||
                  !model.destinationLocationId
                }
                onClick={() => send.mutate()}
                data-testid="transfer-wa-send-selected"
              >
                {send.isPending ? (
                  <Loader2 className="h-4 w-4 me-2 animate-spin" />
                ) : (
                  <MessageCircle className="h-4 w-4 me-2" />
                )}
                {tNode("stock-transfer-order.sendToGroups", {
                  count: selectedGroupIds.length,
                  count2: selectedGroupIds.length || "",
                })}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SendDialogHeader({ mode }: { mode: "manual" | "approval" }) {
  const { t, tNode } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <MessageCircle className="h-5 w-5 text-success-soft-foreground" />
        {t("stock-transfer-order.sendTransferToWhatsapp")}
      </DialogTitle>
      <DialogDescription>
        {mode === "approval" ? (
          t("stock-transfer-order.requestOneFullBatch")
        ) : (
          <>
            {tNode("stock-transfer-order.sendTheStockTransfer", {
              strong: <strong>{t("stock-transfer-order.withoutCost")}</strong>,
            })}
          </>
        )}
      </DialogDescription>
    </DialogHeader>
  );
}

function SendResults({ result }: { result: SendResult }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <div className="space-y-1 rounded-md border p-3 text-sm">
      {result.results.map((group) => (
        <div key={group.groupId} className="flex items-start gap-2">
          {group.success ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 text-success-soft-foreground" />
          ) : (
            <XCircle className="mt-0.5 h-4 w-4 text-destructive" />
          )}
          <div>
            <strong>{group.name}:</strong>{" "}
            {group.success ? t("stock-transfer-order.sent") : group.error || t("stock-transfer-order.failed")}
          </div>
        </div>
      ))}
    </div>
  );
}

function GroupLabel({ group }: { group: { name: string } }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <div className="min-w-0">
      <div className="font-medium text-sm">{group.name}</div>
      <div className="text-xs text-muted-foreground">{t("stock-transfer-order.whatsappGroup")}</div>
    </div>
  );
}
