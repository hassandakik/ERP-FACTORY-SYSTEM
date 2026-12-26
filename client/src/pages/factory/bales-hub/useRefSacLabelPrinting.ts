import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { assertRefSacPrintImagesReady } from "./refSacPrintReadiness";
import { apiRequest } from "@/lib/queryClient";
import {
  refSacLabelRequest,
  refSacLabelResponse,
  type RefSacLabelJob,
  type RefSacLabelLayout,
  type RefSacLabelSelection,
} from "@shared/factoryRefSacLabels";
import { buildRefSacLabelHtml } from "./refSacLabelHtml";
import { printDocument } from "@/lib/printDocument";
import { buildRefSacZpl } from "./refSacLabelZpl";
import { printRawZpl } from "@/lib/zebraPrint";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

export function useRefSacLabelPrinting(companyId: number, url: string) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const [layout, setLayout] = useState<RefSacLabelLayout>("sticker");
  const [includePrice, setIncludePrice] = useState(false);
  const [job, setJob] = useState<RefSacLabelJob | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [browserPending, setBrowserPending] = useState(false);
  const browserBusy = useRef(false);
  const prepare = useRecordChangeMutation({
    mutationFn: async (selection: RefSacLabelSelection) => {
      const body = refSacLabelRequest.parse({ ...selection, expectedCompanyId: companyId, layout, includePrice });
      const response = await apiRequest("POST", url + "/labels", body);
      const result = refSacLabelResponse.parse(await response.json());
      if (
        result.layout !== body.layout ||
        result.includePrice !== body.includePrice ||
        result.labels.some(
          (label) => label.masterReference !== result.masterReference || body.includePrice !== !!label.price
        )
      ) {
        throw new Error(t("factory-stock.preparedLabelDataDid"));
      }
      if (
        new Set(result.labels.map((label) => label.referenceNumber)).size !== result.labels.length ||
        (body.selection === "selected" &&
          (result.labels.length !== body.references.length ||
            result.labels.some((label, i) => label.referenceNumber !== body.references[i])))
      ) {
        throw new Error(t("factory-stock.preparedLabelReferencesDid"));
      }
      return result;
    },
    onMutate: () => {
      setJob(null);
      setMessage("");
      setError(false);
    },
    onSuccess: (result) => {
      setJob(result);
      setMessage(t("factory-stock.labelSPrepared", { count: String(result.labels.length) }));
    },
    onError: (err) => {
      setError(true);
      setMessage(err instanceof Error ? err.message : t("factory-stock.unableToPrepareLabels"));
    },
  });
  const zebra = useRecordChangeMutation({
    mutationFn: async (prepared: RefSacLabelJob) => printRawZpl(buildRefSacZpl(prepared)),
    onSuccess: () => {
      setError(false);
      setMessage(t("factory-stock.labelJobSentTo"));
    },
    onError: createZebraOnError({ setError, setMessage, t }),
  });
  async function browserPrint() {
    if (!job || browserBusy.current) return;
    browserBusy.current = true;
    setBrowserPending(true);
    let opened: Window | null = null;
    try {
      // Reserve the popup synchronously on the actual button click, but do
      // not use the shared helper's automatic print timeout.
      opened = printDocument(buildRefSacLabelHtml(job), {
        print: false,
        features: "width=800,height=720",
        onBlocked: () => undefined,
      });
      if (!opened) throw new Error(t("factory-stock.allowPopUpsThen"));
      opened.opener = null;
      await assertRefSacPrintImagesReady(opened.document, job.labels.length);
      if (opened.closed) throw new Error(t("factory-stock.thePrintWindowWas"));
      opened.focus();
      opened.print();
      setError(false);
      setMessage(t("factory-stock.printDialogOpenedConfirm"));
    } catch (err) {
      if (opened && !opened.closed) opened.close();
      setError(true);
      setMessage(err instanceof Error ? err.message : t("factory-stock.unableToPrintThe"));
    } finally {
      browserBusy.current = false;
      setBrowserPending(false);
    }
  }
  function clear() {
    setJob(null);
    setMessage("");
    setError(false);
  }
  return {
    layout,
    includePrice,
    job,
    message,
    error,
    pending: prepare.isPending || zebra.isPending || browserPending,
    setLayout: (value: RefSacLabelLayout) => {
      clear();
      setLayout(value);
    },
    setIncludePrice: (value: boolean) => {
      clear();
      setIncludePrice(value);
    },
    prepare: (selection: RefSacLabelSelection) => prepare.mutate(selection),
    browserPrint,
    zebraPrint: () => {
      if (job) zebra.mutate(job);
    },
    clear,
  };
}

function createZebraOnError({
  setError,
  setMessage,
  t,
}: {
  setError: Dispatch<SetStateAction<boolean>>;
  setMessage: Dispatch<SetStateAction<string>>;
  t: typeof factoryStockText;
}) {
  return (err: Error) => {
    setError(true);
    setMessage(
      t("factory-stock.checkThePrinterBefore", {
        value: String(err instanceof Error ? err.message : t("factory-stock.zebraPrintingFailed")),
      })
    );
  };
}
