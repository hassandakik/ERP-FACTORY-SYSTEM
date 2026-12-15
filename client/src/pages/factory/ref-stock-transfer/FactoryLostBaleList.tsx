import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiRequest } from "@/lib/queryClient";
import type { FactoryLostBaleRow } from "@shared/factoryLostBales";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

const BASE = "/api/factory/ref-stock-transfers/lost";
type LostPage = { rows: FactoryLostBaleRow[]; nextAfterId: number | null };

export function FactoryLostBaleList({
  companyId,
  exportRows,
}: {
  companyId: number;
  exportRows: (name: string, rows: FactoryLostBaleRow[]) => void;
}) {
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
        <CardTitle>Currently lost bales</CardTitle>
        <p className="text-sm text-muted-foreground">
          These bales remain in book inventory, but are unavailable for loading and Factory POS. Open a REF to recover
          it.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {page.isLoading && <p role="status">Loading lost bales…</p>}
        {page.isError && (
          <Button variant="outline" onClick={() => void page.refetch()}>
            Retry lost list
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
                Export this page
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={cursors.length <= 1}
                onClick={() => setCursors((previous) => previous.slice(0, -1))}
              >
                Previous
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
                Next
              </Button>
              <span className="text-sm text-muted-foreground">Page {cursors.length}</span>
            </div>
            {data.rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No lost bales on this page.</p>
            ) : (
              <div className="max-h-96 overflow-auto rounded-md border">
                <MobileCardsTable className="w-full text-start text-sm">
                  <thead className="sticky top-0 bg-muted">
                    <tr>
                      {["REF code", "Product", "Last known location", "Kg", "Status"].map((h) => (
                        <th className="p-2" key={h}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((row) => (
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
                        <td className="p-2">{row.locationName || "Unknown"}</td>
                        <td className="p-2">{row.weightKg}</td>
                        <td className="p-2 font-semibold text-destructive">Lost</td>
                      </tr>
                    ))}
                  </tbody>
                </MobileCardsTable>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
