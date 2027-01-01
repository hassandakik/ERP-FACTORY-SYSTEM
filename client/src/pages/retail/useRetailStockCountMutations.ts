// Mutations of the retail stock count screen (see useRetailStockCountState).
import { defined } from "@shared/defined";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { isRecord } from "@shared/typeGuards";
import {
  createRetailStockCountSession,
  scanRetailStockCount,
  transitionRetailStockCount,
  updateRetailStockCountLine,
} from "@/pages/pos/retailApi";
import type { RetailStockCountSession, RetailStockCountSessionLine } from "@/pages/pos/retailTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";
import { useSaveAction } from "@/hooks/use-save-action";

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

const SESSION_LISTS = [["retail-stock-count"], ["retail-stock-counts"]];
const COUNT_LISTS = [
  ...SESSION_LISTS,
  ["retail-stock-count-report"],
  ["retail-stock-count-variance"],
  ["retail-pos-items"],
];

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

  const createMutation = useSaveAction({
    mutationFn: () =>
      createRetailStockCountSession({
        locationId: locationId as number,
        includeAllVariants,
        startNow: true,
      }),
    onAccepted: (created) => setSelectedId(created.id),
    invalidate: COUNT_LISTS,
    waitForRefresh: true,
    success: (created) => ({
      title: t("retail.useRetailStockCountState.stockCountStarted"),
      description: t("retail.useRetailStockCountState.linesSnapshotted", {
        code: created.code,
        lineCount: created.lineCount,
      }),
    }),
    onSaved: () => {
      window.setTimeout(() => scanRef.current?.focus(), 50);
    },
    errorTitle: t("retail.useRetailStockCountState.couldNotStartTheCount"),
  });

  const transitionMutation = useSaveAction({
    mutationFn: (input: { action: "start" | "review" | "recount" | "cancel" }) =>
      transitionRetailStockCount(
        defined(session, "stock count session").id,
        input.action,
        input.action === "cancel" ? { reason: "Canceled from stock count screen" } : {},
        recordChanges
      ),
    invalidate: COUNT_LISTS,
    waitForRefresh: true,
    success: (_data, input) => ({
      title: t("retail.useRetailStockCountState.stockCount", { action: input.action }),
      description: t("retail.useRetailStockCountState.stockCountUpdated", {
        code: session?.code ?? "current session",
      }),
    }),
    errorTitle: t("retail.useRetailStockCountState.actionFailed"),
  });

  const finalizeMutation = useSaveAction({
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
    onAccepted: () => setFinalizeOpen(false),
    invalidate: COUNT_LISTS,
    waitForRefresh: true,
    success: (data) => ({
      title: t("retail.useRetailStockCountState.stockCountFinalized"),
      description: t("retail.useRetailStockCountState.inventoryMovementsWereWrittenByThis", {
        movementsWritten: data.session.movementCount ?? data.session.countedLineCount,
      }),
    }),
    errorTitle: t("retail.useRetailStockCountState.finalizeFailed"),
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

  const scanMutation = useSaveAction({
    mutationFn: (barcode: string) =>
      scanRetailStockCount(
        defined(session, "stock count session").id,
        { barcode, quantity: 1, mode: "increment" },
        recordChanges
      ),
    onAccepted: () => setScanText(""),
    invalidate: SESSION_LISTS,
    waitForRefresh: true,
    success: (data) => {
      // The scan response is typed as { session }; read an optional `line` defensively.
      const line = data && "line" in data ? data.line : undefined;
      return isRecord(line) && line.unexpected
        ? { title: retailText("retail.unexpectedItemCounted"), description: retailText("retail.thisVariantWasNot") }
        : { title: retailText("retail.counted"), description: retailText("retail.quantityIncrementedBy1") };
    },
    errorTitle: t("retail.useRetailStockCountState.scanRejected"),
  });

  const lineMutation = useSaveAction({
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
    invalidate: SESSION_LISTS,
    waitForRefresh: true,
    errorTitle: t("retail.useRetailStockCountState.couldNotUpdateTheLine"),
  });

  return { scanMutation, lineMutation };
}
