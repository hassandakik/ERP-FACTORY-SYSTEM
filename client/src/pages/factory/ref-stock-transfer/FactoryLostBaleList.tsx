import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiRequest } from "@/lib/queryClient";
import type { FactoryLostBaleRow } from "@shared/factoryLostBales";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

const BASE = "/api/factory/ref-stock-transfers/lost";
type LostPage = { rows: FactoryLostBaleRow[]; nextAfterId: number | null };

export function FactoryLostBaleList({
  companyId,
  exportRows,
}: {
  companyId: number;
  exportRows: (name: string, rows: FactoryLostBaleRow[]) => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const [cursors, setCursors] = useState<number[]>([0]);
  const afterId = cursors[cursors.length - 1];
  const page = useQuery<LostPage>({
    queryKey: [BASE, companyId, afterId],
    queryFn: async () =>
      (
        await apiRequest("GET", BASE + "?expectedCompanyId=" + companyId + (afterId ? "&afterId=" + afterId : ""))
      ).json(),
    retry: false,
    staleTime: 0,
  });
  const data = page.data;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("factory-stock.currentlyLostBales")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("factory-stock.theseBalesRemainIn")}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {page.isLoading && <p role="status">{t("factory-stock.loadingLostBales")}</p>}
        {page.isError && (
          <Button variant="outline" onClick={() => void page.refetch()}>
            {t("factory-stock.retryLostList")}
          </Button>
        )}
        {data && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => exportRows("Lost-bales-page-" + cursors.length, data.rows)}
              >
                {t("factory-stock.exportThisPage")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={cursors.length <= 1}
                onClick={() => setCursors((previous) => previous.slice(0, -1))}
              >
                {t("factory-stock.previous")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={data.nextAfterId === null}
                onClick={() => {
                  const nextAfterId = data.nextAfterId;
                  if (nextAfterId !== null) setCursors((previous) => [...previous, nextAfterId]);
                }}
              >
                {t("factory-stock.next")}
              </Button>
              <span className="text-sm text-muted-foreground">
                {tNode("factory-stock.page2", { count: cursors.length })}
              </span>
            </div>
            {data.rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("factory-stock.noLostBalesOn")}</p>
            ) : (
              <LostBalesTable rows={data.rows} />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function LostBalesTable({ rows }: { rows: FactoryLostBaleRow[] }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="max-h-96 overflow-auto rounded-md border">
      <MobileCardsTable className="w-full text-start text-sm">
        <thead className="sticky top-0 bg-muted">
          <tr>
            {[
              factoryStockText("factory-stock.refCode2"),
              factoryStockText("factory-stock.product"),
              factoryStockText("factory-stock.lastKnownLocation"),
              factoryStockText("factory-stock.kg16"),
              factoryStockText("factory-stock.status"),
            ].map((h) => (
              <th className="p-2" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr className="border-t" key={row.baleId}>
              <td className="p-2">
                <Link
                  className="font-mono text-primary underline"
                  href={"/factory/barcode-lookup?ref=" + encodeURIComponent(row.reference)}
                >
                  {row.reference}
                </Link>
              </td>
              <td className="p-2">
                {row.articleCode} · {row.productName}
              </td>
              <td className="p-2">{row.locationName || t("factory-stock.unknown")}</td>
              <td className="p-2">{row.weightKg}</td>
              <td className="p-2 font-semibold text-destructive">{t("factory-stock.lost")}</td>
            </tr>
          ))}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}
