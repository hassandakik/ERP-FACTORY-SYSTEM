import { PaginationBar } from "@/components/PaginationBar";
import { useInfiniteQuery } from "@tanstack/react-query";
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
  const { t } = useModuleTranslation(factoryStockCatalog);
  const lost = useInfiniteQuery({
    queryKey: [BASE, companyId, "loaded-pages"],
    initialPageParam: 0,
    queryFn: async ({ pageParam: afterId }): Promise<LostPage> =>
      (
        await apiRequest("GET", BASE + "?expectedCompanyId=" + companyId + (afterId ? "&afterId=" + afterId : ""))
      ).json(),
    getNextPageParam: (last) => last.nextAfterId ?? undefined,
    retry: false,
    staleTime: 0,
  });
  const rows = lost.data?.pages.flatMap((page) => page.rows);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("factory-stock.currentlyLostBales")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("factory-stock.theseBalesRemainIn")}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {lost.isLoading && <p role="status">{t("factory-stock.loadingLostBales")}</p>}
        {lost.isLoadingError && (
          <Button variant="outline" onClick={() => void lost.refetch()}>
            {t("factory-stock.retryLostList")}
          </Button>
        )}
        {rows && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => exportRows("Lost-bales", rows)}>
                {t("factory-stock.exportThisPage")}
              </Button>
            </div>
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("factory-stock.noLostBalesOn")}</p>
            ) : (
              <LostBalesTable rows={rows} />
            )}
            <PaginationBar
              page={lost.data?.pages.length ?? 1}
              loadedCount={rows.length}
              hasMore={lost.hasNextPage}
              onPageChange={() => void lost.fetchNextPage()}
              loadMore={{
                isPending: lost.isFetchingNextPage,
                isError: lost.isFetchNextPageError,
                retry: () => void lost.fetchNextPage(),
              }}
            />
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
