import { addDays } from "@shared/factoryIntelligence/calendar";
import { defined } from "@shared/defined";
import type { ClientErrorLike } from "@/lib/clientError";
import { useState, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { invalidateApiFamily } from "@/lib/frontendDataArchitecture";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { EnrichedContainerRow, DrawerForm, seedForm, canEditTrackedContainer } from "./gitContainerTypes";
import { ContainerDrawerForm } from "./ContainerDrawerForm";
import { gitTrackingPatchUrl } from "./gitTrackingPatchUrl";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog, gitContainersText } from "@/i18n/catalog/git-containers";

function computeMaxOffload(form: DrawerForm | null): string | null {
  if (!form?.borderDate) return null;
  const t = (form.transporter ?? "").toUpperCase();
  const days = t.includes("FARHAT") || t.includes("CONTINENTAL") ? 11 : 14;
  return addDays(form.borderDate.slice(0, 10), days);
}

function computeDaysDelayed(form: DrawerForm | null): number | null {
  if ((form?.numberPlate ?? "").trim()) return null;
  if (!form?.eta) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const arrival = new Date(form.eta);
  if (isNaN(arrival.getTime())) return null;
  const diff = Math.floor((today.getTime() - arrival.getTime()) / 86400000);
  return diff > 0 ? diff : null;
}

/** Empty strings are sent as null. */
function orNull<T>(value: T): T | null {
  return value || null;
}

function drawerFormPayload(form: DrawerForm): Record<string, unknown> {
  return {
    eta: orNull(form.eta),
    status: form.status,
    transporter: orNull(form.transporter),
    transportFee: orNull(form.transportFee),
    numberPlate: orNull(form.numberPlate),
    trackingLocation: orNull(form.trackingLocation),
    borderDate: orNull(form.borderDate),
    agent: orNull(form.agent),
    dutyFee: orNull(form.dutyFee),
    docReceived: form.docReceived,
    docsSentDate: orNull(form.docsSentDate),
    trackingLink: orNull(form.trackingLink),
    trackingDescription: orNull(form.trackingDescription),
    blDocs: orNull(form.blDocs),
    shopName: orNull(form.shopName),
  };
}

/** Why the container was not saved. */
const saveFailedMessage = (err: ClientErrorLike) => ({
  title: gitContainersText("git-containers.saveFailed"),
  description: err?.message ?? gitContainersText("git-containers.unknownError"),
  variant: "destructive" as const,
});

/** Which container was saved. */
const savedMessage = (container: EnrichedContainerRow | null) => ({
  title: gitContainersText("git-containers.saved"),
  description: gitContainersText("git-containers.updated", { containerNumber: String(container?.containerNumber) }),
});

export function ContainerDrawer({
  container,
  open,
  onClose,
  sessionCompanyId,
  readOnly = false,
}: {
  container: EnrichedContainerRow | null;
  open: boolean;
  onClose: () => void;
  sessionCompanyId: number | null;
  readOnly?: boolean;
}) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(gitContainersCatalog);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<DrawerForm | null>(null);

  useEffect(() => {
    if (open && container) {
      setForm(seedForm(container));
    }
  }, [open, container]);

  const set = <K extends keyof DrawerForm>(field: K, val: DrawerForm[K]) =>
    setForm((prev) => (prev ? { ...prev, [field]: val } : prev));

  const canEdit = canEditTrackedContainer(container, sessionCompanyId, readOnly);

  const maxOffload = computeMaxOffload(form);

  const daysDelayed = computeDaysDelayed(form);

  const mutation = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      apiRequest("PATCH", gitTrackingPatchUrl(defined(container, "tracked container").id), data),
    onSuccess: () => {
      void invalidateApiFamily(queryClient, "/api/git/containers");
      toast(savedMessage(container));
      onClose();
    },
    onError: (err: ClientErrorLike) => {
      toast(saveFailedMessage(err));
    },
  });

  function handleSave() {
    if (!container || !form || !canEdit) return;
    mutation.mutate(drawerFormPayload(form));
  }

  if (!container || !form) return null;

  return (
    <Sheet
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader className="pb-2">
          <SheetTitle className="text-base font-mono">{container.containerNumber}</SheetTitle>
          <SheetDescription className="text-xs">
            {mtNode("git-containers.containerLogistics", { companyName: container.companyName })}
          </SheetDescription>
        </SheetHeader>

        <ContainerDrawerForm
          form={form}
          set={set}
          container={container}
          canEdit={canEdit}
          maxOffload={maxOffload}
          daysDelayed={daysDelayed}
        />

        <div className="pt-4 sticky bottom-0 bg-background pb-2">
          <Button
            className="w-full"
            onClick={handleSave}
            disabled={!canEdit || mutation.isPending}
            data-testid="button-save-drawer"
          >
            {mutation.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
            {readOnly ? mt("git-containers.viewOnly") : mt("git-containers.save")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
