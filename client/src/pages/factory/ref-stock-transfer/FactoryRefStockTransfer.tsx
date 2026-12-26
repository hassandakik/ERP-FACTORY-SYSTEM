import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { confirmAction } from "@/components/ConfirmHost";
import { apiRequest } from "@/lib/queryClient";
import { MAX_FACTORY_TRANSFER_REFS, parseFactoryTransferColumn } from "@shared/factoryRefStockTransfer";
import type { FactoryTransferReceipt } from "@shared/factoryRefStockTransfer";
import type { FactoryLostBaleRow, FactoryLostBatchReceipt } from "@shared/factoryLostBales";
import { FactoryLostBaleList } from "./FactoryLostBaleList";
import { RefTransferCodeEntry } from "./RefTransferCodeEntry";
import { RefTransferHistory } from "./RefTransferHistory";
import { RefTransferLocationFields } from "./RefTransferLocationFields";
import { RefTransferPreviewTable } from "./RefTransferPreviewTable";
import { RefTransferStatus } from "./RefTransferStatus";
import { downloadRefRows, readRefReferences } from "./refTransferExcel";
import * as requests from "./refTransferRequests";
import {
  REF_TRANSFER_BASE as BASE,
  errorMessage,
  type RefTransferOptions as Options,
  type RefTransferPreview as Preview,
} from "./refTransferShared";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

const lostHelp = () => factoryStockText("factory-stock.markMissingPhysicalBalesAs");
const transferHelp = () => factoryStockText("factory-stock.movePhysicalBalesBetweenLocations");

export function useRefTransferOptions(companyId: number) {
  return useQuery<Options>({
    queryKey: [BASE, "options", companyId],
    queryFn: async () => (await apiRequest("GET", BASE + "/options?expectedCompanyId=" + companyId)).json(),
    enabled: companyId > 0,
    retry: false,
    staleTime: 0,
  });
}

export default function FactoryRefStockTransfer({ companyId, options }: { companyId: number; options: Options }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const queryClient = useQueryClient();
  const [markLost, setMarkLost] = useState(false);
  const [postedLost, setPostedLost] = useState<FactoryLostBatchReceipt | null>(null);
  const [source, setSource] = useState("");
  const [destination, setDestination] = useState("");
  const [notes, setNotes] = useState("");
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [posted, setPosted] = useState<FactoryTransferReceipt | null>(null);
  const refs = parseFactoryTransferColumn(text);
  const invalidCount = preview?.rows.filter((row) => row.error).length ?? 0;
  const reset = () => {
    setPreview(null);
    setError("");
    setPosted(null);
    setPostedLost(null);
  };
  const form = { companyId, markLost, references: refs, notes, source, destination };
  const inputError = requests.refTransferInputError(form);
  // Runs one request with the busy flag and the error banner handled in one place.
  async function run(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const validate = () => {
    if (inputError) return setError(inputError);
    reset();
    void run(async () => setPreview(await requests.requestRefPreview(form)));
  };
  async function confirmTransfer() {
    if (!preview || invalidCount || busy || !(await confirmAction({ title: requests.confirmTitle(preview) }))) return;
    setError("");
    await run(async () => {
      const receipt = await requests.postRefPreview(preview);
      if (preview.kind === "lost") setPostedLost(receipt);
      else setPosted(receipt);
      setPreview(null);
      setText("");
      setNotes("");
      await queryClient.invalidateQueries();
    });
  }
  async function reverseTransfer(receipt: FactoryTransferReceipt) {
    if (busy || !(await confirmAction({ title: t("factory-stock.reverseThisTransfer") }))) return;
    setError("");
    await run(async () => {
      setPosted(await requests.reverseRefTransfer(companyId, receipt.voucherNumber));
      setPreview(null);
      await queryClient.invalidateQueries();
    });
  }
  const importFile = (file: File) => {
    reset();
    void run(async () => {
      const list = await readRefReferences(file);
      if (list.length > MAX_FACTORY_TRANSFER_REFS) throw new Error(t("factory-stock.maximum5000Ref"));
      setText(list.join("\n"));
    });
  };
  const exportRows = (name: string, rows: FactoryLostBaleRow[]) => {
    void downloadRefRows(name, rows).catch((err) => setError(errorMessage(err)));
  };
  const edit = (setter: (value: string) => void) => (value: string) => {
    reset();
    setter(value);
  };
  return (
    <div className="space-y-4">
      <Card>
        <StockTransferRefCodesCardHeader markLost={markLost} />
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              variant={!markLost ? "default" : "outline"}
              disabled={busy}
              onClick={() => edit(() => setMarkLost(false))("")}
            >
              {t("factory-stock.stockTransfer")}
            </Button>
            <Button
              variant={markLost ? "default" : "outline"}
              disabled={busy}
              onClick={() => edit(() => setMarkLost(true))("")}
            >
              {t("factory-stock.markAsLost")}
            </Button>
          </div>
          <fieldset disabled={busy} className="space-y-4">
            <RefTransferLocationFields
              options={options}
              markLost={markLost}
              source={source}
              destination={destination}
              notes={notes}
              onSource={edit(setSource)}
              onDestination={edit(setDestination)}
              onNotes={edit(setNotes)}
            />
            <RefTransferCodeEntry
              text={text}
              count={refs.length}
              canValidate={!inputError && !busy}
              onText={edit(setText)}
              onAppend={(code) => edit(setText)([text, code].filter(Boolean).join("\n"))}
              onImport={importFile}
              onTemplate={() => exportRows("REF-stock-transfer-template", [])}
              onValidate={validate}
            />
          </fieldset>
          <RefTransferStatus
            busy={busy}
            error={error}
            posted={posted}
            postedLost={postedLost}
            exportRows={exportRows}
          />
          {preview && (
            <RefTransferPreviewTable
              preview={preview}
              invalidCount={invalidCount}
              busy={busy}
              exportRows={exportRows}
              onKeepValid={() =>
                edit(setText)(
                  preview.rows
                    .filter((row) => !row.error)
                    .map((row) => row.reference)
                    .join("\n")
                )
              }
              onConfirm={() => void confirmTransfer()}
            />
          )}
        </CardContent>
      </Card>
      {markLost ? (
        <FactoryLostBaleList companyId={companyId} exportRows={exportRows} />
      ) : (
        <RefTransferHistory
          companyId={companyId}
          busy={busy}
          exportRows={exportRows}
          onReverse={(item) => void reverseTransfer(item)}
        />
      )}
    </div>
  );
}

function StockTransferRefCodesCardHeader({ markLost }: { markLost: boolean }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <ArrowLeftRight className="h-5 w-5" /> {t("factory-stock.stockTransferRefCodes")}
      </CardTitle>
      <p className="text-sm text-muted-foreground">{markLost ? lostHelp() : transferHelp()}</p>
    </CardHeader>
  );
}
