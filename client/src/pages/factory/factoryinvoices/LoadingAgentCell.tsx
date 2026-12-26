import type { Dispatch, SetStateAction } from "react";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { CustomerOrder } from "./types";
import type { EditableShippingField } from "./InvoiceOrderRow";
import { StopRowActivation } from "@/components/StopRowActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { saveErrorToast } from "@/lib/saveErrorToast";

/** Company-scoped reusable agents; never stored only in local component state. */
export function LoadingAgentCell({
  order,
  onSave,
}: {
  order: CustomerOrder;
  onSave: (orderId: number, field: EditableShippingField, value: string) => Promise<void>;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const appMode = useAppMode();
  const api = getApiRequest(appMode);
  const { toast } = useToast();
  const access = useExistingRecordChangeAccess();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const key = companyQueryKey("/api/factory/loading-agents", order.companyId);
  const { data } = useQuery<string[]>({ queryKey: key });
  // Render only names: an unexpected payload must not take the invoice list down.
  const agents = Array.isArray(data) ? data.filter((agent): agent is string => typeof agent === "string") : [];
  const createAgent = useMutation({
    mutationFn: async (value: string) => {
      const response = await api("POST", "/api/factory/loading-agents", { name: value });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || t("factory-sales.failedToSaveAgent"));
      }
      return (await response.json()) as { name: string };
    },
    onSuccess: async ({ name: saved }) => {
      await queryClient.invalidateQueries({ queryKey: key });
      setCreating(false);
      setName("");
      try {
        await onSave(order.id, "agentName", saved);
      } catch (error) {
        toast({ title: t("factory-sales.agentCreatedButNot"), description: String(error), variant: "destructive" });
      }
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.couldNotCreateAgent") }),
  });

  return (
    <StopRowActivation className="min-w-[150px]">
      {creating ? (
        <form
          className="flex items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) createAgent.mutate(name.trim());
          }}
        >
          <NewAgentNameSection name={name} setName={setName} />
          <Button type="submit" size="sm" disabled={!name.trim() || createAgent.isPending}>
            {t("factory-sales.save")}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setCreating(false)}>
            {t("factory-sales.cancel")}
          </Button>
        </form>
      ) : (
        <Select
          value={order.agentName || "__none"}
          disabled={!access.allowed}
          onValueChange={(value) => {
            if (value === "__create") {
              setCreating(true);
              return;
            }
            void onSave(order.id, "agentName", value === "__none" ? "" : value).catch((error) =>
              toast({
                title: t("factory-sales.couldNotAssignAgent"),
                description: String(error),
                variant: "destructive",
              })
            );
          }}
        >
          <SelectTrigger
            className="h-8 min-w-[145px] text-xs"
            aria-label={t("factory-sales.agentForLoading", { id: String(order.id) })}
          >
            <SelectValue placeholder={t("factory-sales.selectAgent")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">{t("factory-sales.noAgent")}</SelectItem>
            {agents.map((agent) => (
              <SelectItem key={agent} value={agent}>
                {agent}
              </SelectItem>
            ))}
            <SelectItem value="__create">{t("factory-sales.addNewAgent")}</SelectItem>
          </SelectContent>
        </Select>
      )}
    </StopRowActivation>
  );
}

function NewAgentNameSection({ name, setName }: { name: string; setName: Dispatch<SetStateAction<string>> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Input
      aria-label={t("factory-sales.newAgentName")}
      maxLength={200}
      autoFocus
      value={name}
      onChange={(event) => setName(event.target.value)}
      className="h-8 min-w-28 text-xs"
      placeholder={t("factory-sales.agentName")}
    />
  );
}
