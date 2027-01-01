import { useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import type { propertiesPoImportText } from "@/i18n/propertiesPoImportTranslations";
import {
  validatePropertiesImportSelections,
  type PropertiesContainerDestinations,
} from "./propertiesDestinationSelections";
import {
  API,
  postForm,
  type TradingSetup,
  type WorkbookPreview,
  type StockVerification,
} from "./PropertiesIntercompanyPOImportTypes";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";

interface ReviewInputs {
  companyId: number;
  supplierId: string;
  file: File | null;
  preview: WorkbookPreview | null;
  previewCompanyId: number | null;
  destinations: PropertiesContainerDestinations;
  setup: TradingSetup | undefined;
  copy: ReturnType<typeof propertiesPoImportText>;
}

export function usePropertiesStockReview(inputs: ReviewInputs) {
  const { companyId, supplierId, file, preview, previewCompanyId, destinations, setup, copy } = inputs;
  const { toast } = useToast();
  const [stockReview, setStockReview] = useState<{
    signature: string;
    file: File;
    data: StockVerification;
  } | null>(null);
  const stockSignature = JSON.stringify({
    companyId,
    supplierId,
    fileSha256: preview?.sha256 ?? "",
    destinations: Object.entries(destinations)
      .map(([containerNumber, selection]) => [containerNumber, selection.destinationCompanyId])
      .sort(([a], [b]) => String(a).localeCompare(String(b))),
  });
  const active = useRef({ file, stockSignature });
  active.current = { file, stockSignature };
  const currentStockReview =
    stockReview?.signature === stockSignature && stockReview.file === file ? stockReview.data : null;
  const verifyStockMutation = useSaveAction({
    mutationFn: async ({ requestedCompanyId, signature }: { requestedCompanyId: number; signature: string }) => {
      if (requestedCompanyId !== companyId || !file || !preview || previewCompanyId !== requestedCompanyId || !setup) {
        throw new Error(copy.stale);
      }
      const verified = validatePropertiesImportSelections(
        preview.containers,
        destinations,
        new Set(setup.destinations.map((destination) => destination.id))
      );
      const body = new FormData();
      body.append("file", file);
      body.append(
        "selections",
        JSON.stringify(
          verified.map((row) => ({
            containerNumber: row.containerNumber,
            destinationCompanyId: row.destinationCompanyId,
          }))
        )
      );
      if (supplierId) body.append("externalSupplierId", supplierId);
      return {
        file,
        signature,
        requestedCompanyId,
        result: await postForm<StockVerification>(`${API}/stock-preview`, body),
      };
    },
    onSaved: ({ file: verifiedFile, signature, requestedCompanyId, result }) => {
      if (
        requestedCompanyId !== companyId ||
        preview?.sha256 !== result.fileSha256 ||
        result.sourceCompanyId !== requestedCompanyId ||
        verifiedFile !== active.current.file ||
        signature !== active.current.stockSignature
      )
        return;
      setStockReview({ file: verifiedFile, signature, data: result });
    },
    // Said below, and only while the answer still belongs to the file on the screen.
    errorTitle: shownOnScreen,
    onFailed: (error, variables) => {
      if (variables.signature !== active.current.stockSignature || file !== active.current.file) return;
      setStockReview(null);
      toast({
        title: copy.stockReviewFailed,
        description: error.message,
        variant: "destructive",
      });
    },
  });

  return { currentStockReview, stockSignature, verifyStockMutation, setStockReview };
}
