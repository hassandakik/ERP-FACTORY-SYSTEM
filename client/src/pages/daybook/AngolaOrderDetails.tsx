import { useQuery } from "@tanstack/react-query";
import type { PurchaseOrder } from "../purchaseorderedit/types";
import { useErpCostFields } from "@/hooks/useErpCostFields";

export function AngolaOrderDetails() {
  const fields = useErpCostFields();
  const allowed = !!fields && !fields.includes("container_costs");
  const { data: po, isError } = useQuery<PurchaseOrder>({
    queryKey: ["/api/purchase-orders/1072", 13, "angola-daybook"],
    enabled: allowed, staleTime: 0, retry: false,
    queryFn: async ({signal}) => {
      const r = await fetch("/api/purchase-orders/1072", {signal, credentials:"include"});
      if (!r.ok) throw new Error("Purchase order unavailable");
      const p = await r.json();
      if (p.id !== 1072 || p.containerId !== 779 || !Array.isArray(p.items)) throw new Error("Order mismatch");
      return p;
    },
  });
  const money = (x: unknown) => Number(x || 0).toLocaleString("en-US",{style:"currency",currency:"USD"});
  return <section className="my-3 rounded-lg border p-3 text-sm">
    <div className="flex flex-wrap gap-3 items-center justify-between">
      <strong>CAAU5989692 · HMD → ANGOLA NEW 2025</strong>
      <a className="underline text-primary" href="/properties/containers/779">View container and sale</a>
    </div>
    {allowed && (!po ? <p>{isError ? "Order details unavailable" : "Loading order…"}</p> :
    <>
      <div className="my-2 flex flex-wrap gap-4">
        <span>PO {po.poNumber} · {po.items.reduce((a,i)=>a+Number(i.quantity),0)} bales</span>
        <a className="underline text-primary" href="/properties/purchase-orders/1072/edit">Open PO editor</a>
      </div>
      <div className="max-h-56 overflow-auto">
        <table className="w-full text-right tabular-nums">
          <thead className="sticky top-0 bg-card"><tr><th className="text-left">Article</th><th>Qty</th><th>Rate</th><th>Total</th></tr></thead>
          <tbody>{po.items.map((i,k)=><tr className="border-t" key={i.id ?? k}><td className="text-left py-1">{i.itemName}</td><td>{Number(i.quantity)}</td><td>{money(i.rate)}</td><td>{money(i.lineTotal ?? Number(i.quantity)*Number(i.rate))}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap gap-3 border-t pt-2">
        {Object.entries({Goods:po.itemsTotal, Freight:po.freight, Documentation:po.documentCharges, "Clearance / other":po.otherCharges, Surcharge:po.surcharge, Fumigation:po.fumigation, Discount:po.discount}).filter(([,v])=>Number(v)).map(([label,value])=><span key={label}>{label} {money(value)}</span>)}
      </div>
    </>)}
  </section>;
}