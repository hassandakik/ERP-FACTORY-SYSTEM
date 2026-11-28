import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { refSacLabelRequest, refSacLabelResponse, type RefSacLabelJob, type RefSacLabelLayout, type RefSacLabelSelection } from "@shared/factoryRefSacLabels";
import { buildRefSacLabelHtml } from "./refSacLabelHtml";
import { printDocument } from "@/lib/printDocument";
import { buildRefSacZpl } from "./refSacLabelZpl";
import { printRawZpl } from "@/lib/zebraPrint";

export function useRefSacLabelPrinting(companyId: number, url: string) {
  const [layout, setLayout] = useState<RefSacLabelLayout>("sticker");
  const [includePrice, setIncludePrice] = useState(false);
  const [job, setJob] = useState<RefSacLabelJob | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const prepare = useMutation({
    mutationFn: async (selection: RefSacLabelSelection) => {
      const body = refSacLabelRequest.parse({ ...selection, expectedCompanyId: companyId, layout, includePrice });
      const response = await apiRequest("POST", url + "/labels", body);
      const result = refSacLabelResponse.parse(await response.json());
      if (result.layout !== body.layout || result.includePrice !== body.includePrice ||
        result.labels.some((label) => label.masterReference !== result.masterReference || (body.includePrice !== !!label.price))) {
        throw new Error("Prepared label data did not match the request.");
      }
      if (new Set(result.labels.map((label) => label.referenceNumber)).size !== result.labels.length ||
        (body.selection === "selected" && (result.labels.length !== body.references.length ||
          result.labels.some((label, i) => label.referenceNumber !== body.references[i])))) {
        throw new Error("Prepared label references did not match the selection.");
      }
      return result;
    },
    onMutate: () => { setJob(null); setMessage(""); setError(false); },
    onSuccess: (result) => { setJob(result); setMessage(result.labels.length + " label(s) prepared."); },
    onError: (err) => { setError(true); setMessage(err instanceof Error ? err.message : "Unable to prepare labels."); },
  });
  const zebra = useMutation({
    mutationFn: async (prepared: RefSacLabelJob) => printRawZpl(buildRefSacZpl(prepared)),
    onSuccess: () => { setError(false); setMessage("Label job sent to the configured Zebra printer."); },
    onError: (err) => { setError(true); setMessage((err instanceof Error ? err.message : "Zebra printing failed.") + " Check the printer before retrying; it may have received the job."); },
  });
  function browserPrint() {
    if (!job) return;
    const opened = printDocument(buildRefSacLabelHtml(job), {
      features: "width=800,height=720",
      onBlocked: () => { setError(true); setMessage("Allow pop-ups, then click Print again."); },
    });
    if (opened) { setError(false); setMessage("Print dialog opened. Confirm the print job on your device."); }
  }
  function clear() {
    setJob(null);
    setMessage("");
    setError(false);
  }
  return {
    layout, includePrice, job, message, error, pending: prepare.isPending || zebra.isPending,
    setLayout: (value: RefSacLabelLayout) => { clear(); setLayout(value); },
    setIncludePrice: (value: boolean) => { clear(); setIncludePrice(value); },
    prepare: (selection: RefSacLabelSelection) => prepare.mutate(selection),
    browserPrint,
    zebraPrint: () => { if (job) zebra.mutate(job); },
    clear,
  };
}
