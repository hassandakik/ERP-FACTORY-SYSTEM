import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RefreshCw } from "lucide-react";
import type { useFactoryPendingInvoiceVerifyModel } from "../useFactoryPendingInvoiceVerifyModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type Model = ReturnType<typeof useFactoryPendingInvoiceVerifyModel>;

export function FactoryPendingInvoiceVerifyDialog7({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const {
    showRecoverDialog,
    setShowRecoverDialog,
    recoverInput,
    setRecoverInput,
    recoverTab,
    setRecoverTab,
    recoverBalesMutation,
    autoRecoverMutation,
  } = model;
  return (
    <Dialog
      open={showRecoverDialog}
      onOpenChange={(open) => {
        setShowRecoverDialog(open);
        if (!open) setRecoverTab("auto");
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("factory-sales.recoverBalesAdmin")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {/* Tab switcher */}
          <div className="flex rounded-md border overflow-hidden text-sm">
            <button
              className={`flex-1 px-3 py-2 font-medium transition-colors ${recoverTab === "auto" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover-elevate"}`}
              onClick={() => setRecoverTab("auto")}
              data-testid="tab-auto-recover"
            >
              {t("factory-sales.autoRecoverFromStock")}
            </button>
            <button
              className={`flex-1 px-3 py-2 font-medium transition-colors border-s ${recoverTab === "manual" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover-elevate"}`}
              onClick={() => setRecoverTab("manual")}
              data-testid="tab-manual-recover"
            >
              {t("factory-sales.manualByReference")}
            </button>
          </div>

          {recoverTab === "auto" && (
            <>
              <p className="text-sm text-muted-foreground">{t("factory-sales.automaticallyFindsBalesFrom")}</p>
              <div className="rounded-md border border-warning-soft-border bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground">
                <strong>{t("factory-sales.important")}</strong> {t("factory-sales.thisPicksBalesBy")}
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setShowRecoverDialog(false)}
                  data-testid="button-cancel-recover"
                >
                  {t("factory-sales.cancel")}
                </Button>
                <Button
                  onClick={() => autoRecoverMutation.mutate()}
                  disabled={autoRecoverMutation.isPending}
                  data-testid="button-confirm-auto-recover"
                >
                  <RefreshCw className={`me-2 h-4 w-4 ${autoRecoverMutation.isPending ? "animate-spin" : ""}`} />
                  {autoRecoverMutation.isPending
                    ? t("factory-sales.recovering")
                    : t("factory-sales.autoRecoverFromStock")}
                </Button>
              </div>
            </>
          )}

          {recoverTab === "manual" && (
            <>
              <p className="text-sm text-muted-foreground">{t("factory-sales.pasteTheBaleReference")}</p>
              <Textarea
                value={recoverInput}
                onChange={(e) => setRecoverInput(e.target.value)}
                placeholder={"BAL-001\nBAL-002\nBAL-003"}
                rows={8}
                className="font-mono text-sm"
                data-testid="input-recover-bales"
              />
              <p className="text-xs text-muted-foreground">
                {tNode("factory-sales.sqlToFindAvailable", {
                  value: (
                    <code className="block mt-1 p-2 bg-muted rounded-sm text-xs whitespace-pre-wrap">
                      {`SELECT reference_number, article_code, status\nFROM factory_bales\nWHERE status IN ('SOLD','RESERVED_FOR_ORDER','IN_STOCK')\nAND NOT EXISTS (\n  SELECT 1 FROM customer_order_bales cob\n  WHERE cob.bale_id = factory_bales.id\n)\nORDER BY updated_at DESC;`}
                    </code>
                  ),
                })}
              </p>
              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setShowRecoverDialog(false)}
                  data-testid="button-cancel-recover"
                >
                  {t("factory-sales.cancel")}
                </Button>
                <Button
                  onClick={() => {
                    const refs = enteredReferences(recoverInput);
                    if (refs.length === 0) return;
                    recoverBalesMutation.mutate(refs);
                  }}
                  disabled={recoverBalesMutation.isPending || !recoverInput.trim()}
                  data-testid="button-confirm-recover"
                >
                  <RefreshCw className={`me-2 h-4 w-4 ${recoverBalesMutation.isPending ? "animate-spin" : ""}`} />
                  {recoverBalesMutation.isPending
                    ? t("factory-sales.recovering")
                    : t("factory-sales.recoverBales", { count: enteredReferences(recoverInput).length })}
                </Button>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** One bale reference per line. */
function enteredReferences(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}
