import { ErrorText } from "@/components/error-help/ErrorText";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { z } from "zod";
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { apiRequest } from "@/lib/queryClient";
import { invalidateBaleCorrectionQueries } from "./invalidateBaleCorrectionQueries";
import type { FactoryBaleStockActionResult } from "@shared/factoryLostBales";
import type { BaleInfo } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodelookupCatalog } from "@/i18n/catalog/barcodelookup";
import { refreshLists } from "@/lib/refreshGroups";
import { FormDialog } from "@/components/form-dialog/FormDialog";

const BASE = "/api/factory/bales/lookup/stock-actions";

function useStockAction({
  bale,
  reference,
  location,
  onUpdated,
}: {
  bale: BaleInfo;
  reference: string;
  location: { id: number; name: string };
  onUpdated: (reference: string) => void;
}) {
  const { selectedCompany } = useCompany();
  const appMode = useAppMode();
  const companyId = selectedCompany?.id ?? 0;
  const queryClient = useQueryClient();
  const recover = bale.status === "LOST";
  const form = useDestinationForm(recover, location.id, appMode, companyId);
  const { destination, notes, requestId, options, busy, setBusy, setError, setOpen } = form;
  const recordChanges = useExistingRecordChangeAccess();
  const unavailable =
    !recordChanges.allowed ||
    appMode !== "factory" ||
    !companyId ||
    !reference ||
    bale.archivedRecord ||
    !["LOST", "IN_STOCK"].includes(bale.status);

  async function submit() {
    if (busy || !destination || (!recover && Number(destination) === location.id)) return;
    if (!options.data?.some((row) => row.id === Number(destination))) return;
    setBusy(true);
    setError("");
    try {
      requestId.current ??= crypto.randomUUID();
      const result = await postBaleAction({
        expectedCompanyId: companyId,
        baleId: bale.id,
        reference,
        expectedStatus: recover ? "LOST" : "IN_STOCK",
        sourceLocationId: location.id,
        destinationLocationId: Number(destination),
        notes: notes.trim(),
        requestId: requestId.current,
      });
      setOpen(false);
      refreshBaleQueries(queryClient);
      onUpdated(result.reference);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  return {
    unavailable,
    reference,
    bale,
    location,
    recover,
    ...form,
    submit,
  };
}
export function BarcodeBaleStockActions(props: Parameters<typeof useStockAction>[0]) {
  const { t, tNode } = useModuleTranslation(barcodelookupCatalog);
  const state = useStockAction(props);
  if (state.unavailable) return null;
  const { form, destination, options, submit } = state;
  const { reference, bale, location, recover, open, setOpen, busy, requestId, setError, error, notes, setNotes } =
    state;
  return (
    <>
      <OpenStockActionButton recover={recover} setOpen={setOpen} />
      <FormDialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
        title={recover ? t("barcodelookup.recoverLostBale") : t("barcodelookup.moveBaleAnother")}
        description={recover ? t("barcodelookup.confirmBale") : t("barcodelookup.sameRefCostBasis")}
        bodyClassName="gap-3"
        form={form}
        resetValues={() => form.getValues()}
        onSubmit={submit}
        submit={{
          label: recover ? t("barcodelookup.returnStock") : t("barcodelookup.confirmMove"),
          pendingLabel: t("barcodelookup.saving"),
          disabled: !destination || !options.data?.some((row) => row.id === Number(destination)),
        }}
        cancel={{ label: t("barcodelookup.cancel") }}
        pending={busy}
        submitKey="none"
        confirmDiscard={false}
      >
        <p className="text-sm">
          <strong>{reference}</strong> · {bale.productName}
        </p>
        <p className="text-sm text-muted-foreground">
          {tNode("barcodelookup.location", {
            value: recover ? t("barcodelookup.lastKnown") : t("barcodelookup.current"),
            name: location.name,
          })}
        </p>
        <DestinationSelector {...state} />
        <label className="block space-y-1 text-sm">
          {t("barcodelookup.notesOptional")}
          <Input
            maxLength={500}
            value={notes}
            disabled={busy}
            onChange={(event) => {
              setNotes(event.target.value);
              requestId.current = null;
              setError("");
            }}
          />
        </label>
        {error && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {error}
          </ErrorText>
        )}
      </FormDialog>
    </>
  );
}

function DestinationSelector({
  busy,
  options,
  destination,
  setDestination,
  requestId,
  setError,
  recover,
  location,
}: ReturnType<typeof useStockAction>) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  return (
    <>
      <label className="block space-y-1 text-sm">
        {t("barcodelookup.destinationLocation")}
        <select
          className="block w-full rounded-md border bg-background p-2"
          value={destination}
          disabled={busy || options.isLoading}
          onChange={(event) => {
            setDestination(event.target.value);
            requestId.current = null;
            setError("");
          }}
        >
          <option value="">{t("barcodelookup.selectDestination")}</option>
          {options.data
            ?.filter((row) => recover || row.id !== location.id)
            .map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
                {row.id === location.id ? ` ${t("barcodelookup.sameLocation")}` : ""}
              </option>
            ))}
        </select>
      </label>
      {options.isError && (
        <Button type="button" size="sm" variant="outline" onClick={() => void options.refetch()}>
          {t("barcodelookup.retryLoading")}
        </Button>
      )}
    </>
  );
}

async function postBaleAction(input: {
  expectedCompanyId: number;
  baleId: number;
  reference: string;
  expectedStatus: string;
  sourceLocationId: number;
  destinationLocationId: number;
  notes: string;
  requestId: string;
}) {
  const response = await apiRequest("POST", BASE, input);
  const result: FactoryBaleStockActionResult = await response.json();
  return result;
}

function refreshBaleQueries(queryClient: ReturnType<typeof useQueryClient>) {
  invalidateBaleCorrectionQueries(queryClient);
  refreshLists([
    {
      predicate: (query) => {
        const key = query.queryKey[0];
        return (
          typeof key === "string" &&
          (key.startsWith("/api/factory/ref-stock-transfers") ||
            key.startsWith("/api/factory/stock-query") ||
            key.startsWith("/api/factory/net-position"))
        );
      },
    },
  ]);
}

const destinationSchema = z.object({ destination: z.string(), notes: z.string() });

function useDestinationForm(
  recover: boolean,
  locationId: number,
  appMode: ReturnType<typeof useAppMode>,
  companyId: number
) {
  const [open, setOpen] = useState(false);
  const form = useFormDialogForm(destinationSchema, { destination: recover ? String(locationId) : "", notes: "" });
  const [destination, setDestination] = useFormDialogValue(form, "destination");
  const [notes, setNotes] = useFormDialogValue(form, "notes");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef<string | null>(null);
  const options = useQuery<{ id: number; name: string }[]>({
    queryKey: [BASE, "options", companyId],
    queryFn: async () => (await apiRequest("GET", BASE + "/options?expectedCompanyId=" + companyId)).json(),
    enabled: open && appMode === "factory" && companyId > 0,
    retry: false,
    staleTime: 0,
  });

  return {
    form,
    destination,
    setDestination,
    notes,
    setNotes,
    requestId,
    options,
    busy,
    setBusy,
    error,
    setError,
    open,
    setOpen,
  };
}

function OpenStockActionButton({
  recover,
  setOpen,
}: {
  recover: boolean | undefined;
  setOpen: (open: boolean) => void;
}) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() => setOpen(true)}
      data-testid={recover ? "button-recover-lost-bale" : "button-move-stock-bale"}
    >
      {recover ? <Undo2 className="me-1 h-4 w-4" /> : <ArrowLeftRight className="me-1 h-4 w-4" />}
      {recover ? t("barcodelookup.returnStock") : t("barcodelookup.moveLocation")}
    </Button>
  );
}
