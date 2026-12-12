import type { RefSacNetPositionDisclosure } from "@shared/factoryRefSacReports";

export function RefSacNetPositionDisclosureCard({stock}:{stock?:RefSacNetPositionDisclosure}) {
  if(!stock)return null;
  if(stock.basis==="historical-unavailable")return <div role="status" className="rounded-md border p-3 text-sm text-muted-foreground">
    Independent master bale / REF SAC historical inventory valuation is unavailable for this date. No current stock values were substituted.
  </div>;
  return <section className="space-y-2 rounded-lg border bg-card p-4" aria-label="Independent stock valuation">
    <h3 className="font-semibold">Independent master bale / REF SAC stock</h3>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <div><p className="text-xs text-muted-foreground">Remaining master kg</p><strong>{stock.remainingKg}</strong></div>
      <div><p className="text-xs text-muted-foreground">Available sack kg</p><strong>{stock.availableKg}</strong></div>
      <div><p className="text-xs text-muted-foreground">Physical stock kg</p><strong>{stock.physicalKg}</strong></div>
      <div><p className="text-xs text-muted-foreground">Known selling value (USD)</p><strong>${stock.availableSellingUsd}</strong></div>
    </div>
    <p className="text-sm text-muted-foreground">
      {stock.includedSellingUsd!=="0.00"?"$"+stock.includedSellingUsd+" is already included in Stock in Hand (selling mode). Do not add it again.":"No independent stock value is added in cost mode or when no USD selling value is available."}
      {" "}Master remainder and all independent stock costs are unvalued. {stock.nonUsdAvailableCount>0&&"Non-USD prices are excluded."}
    </p>
  </section>;
}
