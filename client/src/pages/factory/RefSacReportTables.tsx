import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { RefSacStockReport } from "@shared/factoryRefSacReports";

const money=(value:string|null)=>value===null?"—":"$"+value;
const PAGE=50;

function Pager({page,count,setPage}:{page:number;count:number;setPage:(value:number)=>void}) {
  const last=Math.max(0,Math.ceil(count/PAGE)-1);
  return <div className="flex items-center justify-between gap-2">
    <Button variant="outline" className="min-h-11" disabled={page===0} onClick={()=>setPage(page-1)}>Previous</Button>
    <span className="text-xs text-muted-foreground">Page {page+1} of {last+1}</span>
    <Button variant="outline" className="min-h-11" disabled={page>=last} onClick={()=>setPage(page+1)}>Next</Button>
  </div>;
}

export function RefSacStockReportTable({report}:{report:RefSacStockReport}) {
  const [page,setPage]=useState(0);
  const current=Math.min(page,Math.max(0,Math.ceil(report.stock.length/PAGE)-1));
  const headings=["Location","Product","Open masters","Remaining master kg","Available sacks","Available sack kg","Physical kg","Sold sacks","Sold kg",...(report.priceVisible?["Selling value (USD)"]:[])];
  return <div className="space-y-2">
    <Table mobileLayout="cards" scrollLabel="Independent master bale and REF SAC stock">
      <TableHeader><TableRow>{headings.map(h=><TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
      <TableBody>
        {report.stock.slice(current*PAGE,(current+1)*PAGE).map(row=><TableRow key={row.locationId+":"+row.productId}>
          <TableCell>{row.locationName}</TableCell>
          <TableCell className="font-medium">{row.productName}<span className="block text-xs text-muted-foreground">{row.articleCode}</span></TableCell>
          <TableCell>{row.openMasterCount}</TableCell><TableCell>{row.remainingKg}</TableCell>
          <TableCell>{row.availableCount}</TableCell><TableCell>{row.availableKg}</TableCell>
          <TableCell className="font-semibold">{row.physicalKg}</TableCell>
          <TableCell>{row.soldCount}</TableCell><TableCell>{row.soldKg}</TableCell>
          {report.priceVisible&&<TableCell>{money(row.availableSellingUsd)}</TableCell>}
        </TableRow>)}
        {!report.stock.length&&<TableRow><TableCell colSpan={headings.length} className="py-6 text-center text-muted-foreground">No independent stock matches these filters.</TableCell></TableRow>}
      </TableBody>
    </Table>
    {report.stock.length>PAGE&&<Pager page={current} count={report.stock.length} setPage={setPage}/>}
  </div>;
}

export function RefSacSalesReportTable({report}:{report:RefSacStockReport}) {
  const [page,setPage]=useState(0);
  const [status,setStatus]=useState("all");
  const filtered=report.sales.filter(row=>status==="all"|| (status==="review"?row.reconciliation==="review":row.status===status));
  const current=Math.min(page,Math.max(0,Math.ceil(filtered.length/PAGE)-1));
  const headings=["Sale / date","Location","Customer","Payment","Status","Sacks","KG",...(report.priceVisible?["REF SAC revenue","Whole sale","All sale lines","Daybook","Receipt revenue","Reconciliation"]:[])];
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-semibold">REF SAC POS sales</h4>
      <label className="flex items-center gap-2 text-sm">Status
        <select className="h-10 rounded-md border bg-background px-2" value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}>
          <option value="all">All sales</option><option value="COMPLETED">Completed</option><option value="VOIDED">Reversed</option>
          {report.priceVisible&&<option value="review">Needs review</option>}
        </select>
      </label>
    </div>
    <Table mobileLayout="cards" scrollLabel="REF SAC POS sale reconciliation">
      <TableHeader><TableRow>{headings.map(h=><TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
      <TableBody>
        {filtered.slice(current*PAGE,(current+1)*PAGE).map(row=><TableRow key={row.saleId}>
          <TableCell className="font-medium">{row.saleNumber}<span className="block text-xs text-muted-foreground">{row.date}</span></TableCell>
          <TableCell>{row.locationName}</TableCell><TableCell>{row.customerName}</TableCell><TableCell>{row.paymentType}</TableCell>
          <TableCell>{row.status==="VOIDED"?"Reversed":row.status==="COMPLETED"?"Completed":row.status}</TableCell>
          <TableCell>{row.sackCount}</TableCell><TableCell>{row.kg}</TableCell>
          {report.priceVisible&&<>
            <TableCell>{money(row.refSacRevenueUsd)}</TableCell><TableCell>{money(row.wholeSaleUsd)}</TableCell>
            <TableCell>{money(row.wholeLineTotalUsd)}</TableCell><TableCell>{money(row.daybookUsd)}</TableCell>
            <TableCell>{money(row.voucherRevenueUsd)}{row.receiptNumber&&<span className="block text-xs text-muted-foreground">{row.receiptNumber}</span>}</TableCell>
            <TableCell className={row.reconciliation==="review"?"font-medium text-destructive":""}>{row.reconciliation==="review"?"Needs review":row.reconciliation==="reversed"?"Reversed / cleared":"Matched"}</TableCell>
          </>}
        </TableRow>)}
        {!filtered.length&&<TableRow><TableCell colSpan={headings.length} className="py-6 text-center text-muted-foreground">No REF SAC POS sales match these filters.</TableCell></TableRow>}
      </TableBody>
    </Table>
    {filtered.length>PAGE&&<Pager page={current} count={filtered.length} setPage={setPage}/>}
  </div>;
}
