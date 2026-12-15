// Mutations of the retail stock count screen (see useRetailStockCountState).
import { defined } from "@shared/defined";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import type { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { queryClient } from "@/lib/queryClient";
import { isRecord } from "@shared/typeGuards";
import {
  createRetailStockCountSession,
  scanRetailStockCount,
  transitionRetailStockCount,
  updateRetailStockCountLine,
} from "@/pages/pos/retailApi";
import type { RetailStockCountSession, RetailStockCountSessionLine } from "@/pages/pos/retailTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export interface RetailStockCountMutationInput {
  session: RetailStockCountSession | null;
  locationId: number | "";
  includeAllVariants: boolean;
  allowUncounted: boolean;
  confirmVariance: boolean;
  finalizeNotes: string;
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>;
  setSelectedId: Dispatch<SetStateAction<number | null>>;
  setFinalizeOpen: Dispatch<SetStateAction<boolean>>;
  setScanText: Dispatch<SetStateAction<string>>;
  scanRef: RefObject<HTMLInputElement | null>;
}

async function refreshAll() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["retail-stock-counts"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-stock-count-report"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-stock-count"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-stock-count-variance"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-pos-items"] }),
  ]);
}

async function refreshSession() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["retail-stock-count"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-stock-counts"] }),
  ]);
}

/** Start, transition and finalize a count session. */
export function useRetailStockCountSessionMutations({
  session,
  locationId,
  includeAllVariants,
  allowUncounted,
  confirmVariance,
  finalizeNotes,
  recordChanges,
  setSelectedId,
  setFinalizeOpen,
  scanRef,
}: Omit<RetailStockCountMutationInput, "setScanText">) {
  const { t } = useModuleTranslation(retailCatalog);
  const { toast } = useToast();

  const createMutation = useMutation({
    mutationFn: () =>
      createRetailStockCountSession({
        locationId: locationId as number,
        includeAllVariants,
        startNow: true,
      }),
    onSuccess: async (created) => {
      setSelectedId(created.id);
      await refreshAll();
      toast({
        title: t("retail.useRetailStockCountState.stockCountStarted"),
        description: t("retail.useRetailStockCountState.linesSnapshotted", {
          code: String(created.code),
          lineCount: String(created.lineCount),
        }),
      });
      window.setTimeout(() => scanRef.current?.focus(), 50);
    },
    onError: (error) =>
      toast({
        title: t("retail.useRetailStockCountState.couldNotStartTheCount"),
        description: error.message,
        variant: "destructive",
      }),
  });

  const transitionMutation = useMutation({
    mutationFn: (input: { action: "start" | "review" | "recount" | "cancel" }) =>
      transitionRetailStockCount(
        defined(session, "stock count session").id,
        input.action,
        input.action === "cancel" ? { reason: "Canceled from stock count screen" } : {},
        recordChanges
      ),
    onSuccess: async (_data, input) => {
      await refreshAll();
      toast({
        title: t("retail.useRetailStockCountState.stockCount", { action: String(input.action) }),
        description: t("retail.useRetailStockCountState.stockCountUpdated", {
          code: String(session?.code ?? "current session"),
        }),
      });
    },
    onError: (error) =>
      toast({
        title: t("retail.useRetailStockCountState.actionFailed"),
        description: error.message,
        variant: "destructive",
      }),
  });

  const finalizeMutation = useMutation({
    mutationFn: () =>
      transitionRetailStockCount(
        defined(session, "stock count session").id,
        "finalize",
        {
          allowUncounted,
          confirmVariance,
          notes: finalizeNotes.trim() || undefined,
        },
        recordChanges
      ),
    onSuccess: async (data) => {
      setFinalizeOpen(false);
      await refreshAll();
      const movementsWritten = data.session.movementCount ?? data.session.countedLineCount;
      toast({
        title: t("retail.useRetailStockCountState.stockCountFinalized"),
        description: t("retail.useRetailStockCountState.inventoryMovementsWereWrittenByThis", {
          movementsWritten: String(movementsWritten),
        }),
      });
    },
    onError: (error) =>
      toast({
        title: t("retail.useRetailStockCountState.finalizeFailed"),
        description: error.message,
        variant: "destructive",
      }),
  });

  return { createMutation, transitionMutation, finalizeMutation };
}

/** Scan a barcode into the count and edit one counted line. */
export function useRetailStockCountLineMutations({
  session,
  recordChanges,
  setScanText,
}: Pick<RetailStockCountMutationInput, "session" | "recordChanges" | "setScanText">) {
  const { t } = useModuleTranslation(retailCatalog);
  const { toast } = useToast();

  const scanMutation = useMutation({
    mutationFn: (barcode: string) =>
      scanRetailStockCount(
        defined(session, "stock count session").id,
        { barcode, quantity: 1, mode: "increment" },
        recordChanges
      ),
    onSuccess: async (data) => {
      setScanText("");
      await refreshSession();
      // The scan response is typed as { session }; read an optional `line` defensively.
      const line = data && "line" in data ? data.line : undefined;
      const unexpected = isRecord(line) && line.unexpected;
      toast({
        title: unexpected ? "Unexpected item counted" : "Counted",
        description: unexpected
          ? "This variant was not in the snapshot — it will be reviewed as an unexpected line."
          : "Quantity incremented by 1.",
      });
    },
    onError: (error) =>
      toast({
        title: t("retail.useRetailStockCountState.scanRejected"),
        description: error.message,
        variant: "destructive",
      }),
  });

  const lineMutation = useMutation({
    mutationFn: (input: {
      line: RetailStockCountSessionLine;
      countedQuantity?: number;
      recountRequired?: boolean;
      notes?: string;
    }) =>
      updateRetailStockCountLine(
        defined(session, "stock count session").id,
        input.line.id,
        {
          countedQuantity: input.countedQuantity,
          recountRequired: input.recountRequired,
          notes: input.notes,
        },
        recordChanges
      ),
    onSuccess: async () => {
      await refreshSession();
    },
    onError: (error) =>
      toast({
        title: t("retail.useRetailStockCountState.couldNotUpdateTheLine"),
        description: error.message,
        variant: "destructive",
      }),
  });

  return { scanMutation, lineMutation };
}
