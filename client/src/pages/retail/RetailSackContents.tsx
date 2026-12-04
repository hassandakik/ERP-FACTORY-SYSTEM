import { useRef,useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest,queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { useSackReviewGuard } from "./useSackReviewGuard";
import { confirmAction } from "@/components/ConfirmHost";
import { uploadRetailPhoto } from "./retailPhotoUpload";
import { downloadSupplierTemplate,parseRetailSupplierSpreadsheetFile } from "./retailSupplierImportSpreadsheet";
import type { RetailSupplierImportRow } from "./retailSupplierImportDraft";

export type SackItem={rowNumber:number;name:string;category:string;brand:string;size:string;color:string;
  quantity:number;sellingPrice:number;sku:string;barcode:string;description?:string;imageUrls:string[]};
type Item=Omit<SackItem,"rowNumber">;
export type SackContentsRecord={operationId:number;version:number;status:string;currency:string;totalCost:string;
  baseTotal?:string;exchangeRate?:string;contents?:SackItem[];contentsPreview?:{quantity:number;averageCost:string|null;baseTotal:string}};
type Change={kind:"append";source:"manual"|"excel";lines:Item[];fileDigest?:string}|
  {kind:"edit";rowNumber:number;line:Item}|{kind:"remove";rowNumber:number};
const empty=()=>({name:"",category:"",brand:"Other / No Brand",size:"One Size",color:"Default",quantity:"1",
  sellingPrice:"0",sku:"",barcode:"",description:"",imageUrls:[] as string[]});
type Form=ReturnType<typeof empty>;
const fields=[
  ["name","Item name",240],["category","Category",160],["brand","Brand",120],["size","Size",100],
  ["color","Color",100],["sku","SKU",191],["barcode","Barcode",191],["description","Description",5000],
] as const;
const excelLine=(row:RetailSupplierImportRow):Item=>({
  name:row.name,category:row.category,brand:row.brand,size:row.size,color:row.color,quantity:row.quantity,
  sellingPrice:row.sellingPrice,sku:row.sku,barcode:row.barcode,description:row.description,imageUrls:[],
});
export function RetailSackContents({companyId,record,disabled,onBusyChange}:{
  companyId:number;record:SackContentsRecord;disabled:boolean;onBusyChange:(busy:boolean)=>void;
}){
  const {selectedCompany}=useCompany();
  const [form,setForm]=useState<Form>(empty);
  const [edit,setEdit]=useState<number|null>(null);
  const [editVersion,setEditVersion]=useState<number|null>(null);
  const [file,setFile]=useState<{name:string;digest:string;rows:RetailSupplierImportRow[]}|null>(null);
  const [reading,setReading]=useState(false);
  const [uploading,setUploading]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [page,setPage]=useState(0);
  const [search,setSearch]=useState("");
  const retry=useRef<{key:string;payload:Change & {expectedVersion:number;requestId:string}}|null>(null);
  const active=selectedCompany?.id===companyId;
  const rows=record.contents??[];
  const quantity=rows.reduce((sum,r)=>sum+r.quantity,0);
  const base=Number(record.baseTotal??(Number(record.totalCost)/(record.currency==="USD"?1:Number(record.exchangeRate))));
  const average=quantity&&Number.isFinite(base)?(base/quantity).toFixed(6):null;
  const filtered=rows.filter(r=>[r.name,r.category,r.brand,r.color,r.size,r.sku,r.barcode,String(r.rowNumber)].some(v=>v.toLowerCase().includes(search.trim().toLowerCase())));
  const pageIndex=Math.min(page,Math.max(0,Math.ceil(filtered.length/50)-1));
  const update=useMutation({
    mutationFn:async(change:Change)=>{
      if(!active)throw new Error("Company changed; reopen Sack Management");
      const expectedVersion=change.kind==="edit"?editVersion:record.version;
      if(expectedVersion===null)throw new Error("Reopen the item before editing");
      const key=JSON.stringify({expectedVersion,change});
      if(retry.current?.key!==key)retry.current={key,payload:{...change,expectedVersion,requestId:crypto.randomUUID()}};
      const payload=retry.current!.payload;
      return (await apiRequest("POST",`/api/retail/sack-intake/${record.operationId}/contents`,payload)).json();
    },
    onMutate:()=>{onBusyChange(true);setError("");setNotice("");},
    onSuccess:async(_result,change)=>{
      retry.current=null;
      if(change.kind==="append"&&change.source==="excel")setFile(null);
      else if(change.kind!=="remove"){setForm(empty());setEdit(null);setEditVersion(null);}
      setNotice("Sack contents saved.");
      await Promise.all([
        queryClient.invalidateQueries({queryKey:["retail-sack-intake-detail",companyId,record.operationId]}),
        queryClient.invalidateQueries({queryKey:["retail-sack-intakes",companyId]}),
      ]);
    },
    onError:e=>setError(e.message),
    onSettled:()=>onBusyChange(false),
  });
  const busy=disabled||!active||reading||uploading||update.isPending;
  const reviewIsCurrent=useSackReviewGuard(companyId,!busy,record);
  const valid=Boolean(form.name.trim()&&form.category.trim()&&/^\d+$/.test(form.quantity)&&Number(form.quantity)>0&&Number(form.quantity)<=100000&&
    /^\d+(?:\.\d{1,4})?$/.test(form.sellingPrice)&&Number(form.sellingPrice)<=1e9);
  function saveItem(){
    if(!valid||busy)return;
    if(edit!==null&&editVersion!==record.version){setError("Sack changed while editing. Reopen the item before saving.");return;}
    const line:Item={...form,name:form.name.trim(),category:form.category.trim(),
      brand:form.brand.trim()||"Other / No Brand",size:form.size.trim()||"One Size",color:form.color.trim()||"Default",
      quantity:Number(form.quantity),sellingPrice:Number(form.sellingPrice)};
    update.mutate(edit===null?{kind:"append",source:"manual",lines:[line]}:{kind:"edit",rowNumber:edit,line});
  }
  async function readFile(input:File){
    setReading(true);onBusyChange(true);setError("");setNotice("");setFile(null);
    try{
      const bytes=await input.arrayBuffer();
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))).map(b=>b.toString(16).padStart(2,"0")).join("");
      const parsed=await parseRetailSupplierSpreadsheetFile(input,{costMode:"sack"});
      setFile({name:input.name,digest,rows:parsed});
    }catch(e){setError(e instanceof Error?e.message:String(e));}
    finally{setReading(false);onBusyChange(false);}
  }
  async function addPhoto(input:File){
    if(form.imageUrls.length>=4||busy)return;
    setUploading(true);onBusyChange(true);setError("");
    try{
      const url=await uploadRetailPhoto(input);
      setForm(previous=>({...previous,imageUrls:[...previous.imageUrls,url].slice(0,4)}));
    }catch(e){setError(e instanceof Error?e.message:String(e));}
    finally{setUploading(false);onBusyChange(false);}
  }
  const invalid=file?.rows.filter(r=>r.errors.length)??[];
  return <div className="space-y-4 rounded-lg border p-4">
    <div>
      <h4 className="font-semibold">Sack items</h4>
      <p className="text-sm text-muted-foreground">Record the physical pieces inside this sack. Saving contents does not add sellable stock or post another supplier credit.</p>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-sm">
      <div className="rounded border p-2">Item rows <strong className="block">{rows.length.toLocaleString()}</strong></div>
      <div className="rounded border p-2">Total pieces <strong className="block">{quantity.toLocaleString()}</strong></div>
      <div className="rounded border p-2">Sack cost <strong className="block">{record.currency} {record.totalCost}</strong></div>
      <div className="rounded border p-2">Average cost / piece (USD) <strong className="block">{record.contentsPreview?.averageCost??average??"—"}</strong></div>
    </div>
    <section className="space-y-2 rounded-md border p-3">
      <h5 className="font-medium">{edit===null?"Add an item manually":"Edit item #"+edit}</h5>
      <div className="grid gap-2 sm:grid-cols-3">
        {fields.map(([key,label,max])=><label key={key} className="text-sm">{label}<Input disabled={busy} value={form[key]} maxLength={max}
          onChange={e=>setForm(p=>({...p,[key]:e.target.value}))}/></label>)}
        <label className="text-sm">Quantity<Input inputMode="numeric" disabled={busy} value={form.quantity} onChange={e=>setForm(p=>({...p,quantity:e.target.value}))}/></label>
        <label className="text-sm">Selling price (USD)<Input inputMode="decimal" disabled={busy} value={form.sellingPrice} onChange={e=>setForm(p=>({...p,sellingPrice:e.target.value}))}/></label>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        {form.imageUrls.map(url=><div key={url} className="flex flex-col items-center">
          <img src={url} alt="Item photo" className="h-16 w-16 rounded object-cover"/>
          <Button size="sm" variant="ghost" disabled={busy} onClick={()=>setForm(p=>({...p,imageUrls:p.imageUrls.filter(v=>v!==url)}))}>Remove</Button>
        </div>)}
        <label className="text-sm">Item photos (optional, max 4)
          <Input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={busy||form.imageUrls.length>=4}
            onChange={e=>{const input=e.target.files?.[0];e.target.value="";if(input)void addPhoto(input);}}/>
        </label>
      </div>
      <div className="flex gap-2"><Button disabled={busy||!valid} onClick={saveItem}>{update.isPending?"Saving…":edit===null?"Add item":"Save changes"}</Button>
        {edit!==null&&<Button variant="outline" disabled={busy} onClick={()=>{setEdit(null);setEditVersion(null);setForm(empty());}}>Cancel edit</Button>}</div>
    </section>
    <section className="space-y-2 rounded-md border p-3">
      <h5 className="font-medium">Import items from Excel</h5>
      <p className="text-sm text-muted-foreground">Use the existing supplier import template. Cost Price is ignored; the confirmed sack cost determines the average. Files append to saved items.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={()=>void downloadSupplierTemplate().catch(e=>setError(String(e)))}>Download existing template</Button>
        <Input className="max-w-sm" type="file" accept=".xlsx,.csv" disabled={busy} onChange={e=>{const input=e.target.files?.[0];e.target.value="";if(input)void readFile(input);}}/>
      </div>
      {reading&&<p className="text-sm">Reading spreadsheet…</p>}
      {file&&<>
        <p className="text-sm">{file.name} · {file.rows.length} rows · {file.rows.reduce((sum,r)=>sum+r.quantity,0)} pieces · {invalid.length} invalid</p>
        {invalid.length>0&&<div role="alert" className="text-sm text-destructive max-h-40 overflow-auto">
          {invalid.map(r=><p key={r.rowNumber}>Excel row {r.rowNumber}: {r.errors.join("; ")}</p>)}</div>}
        <div className="max-h-48 overflow-auto"><table className="w-full text-sm text-left"><thead><tr><th>Excel row</th><th>Item</th><th>Qty</th><th>Price</th></tr></thead>
          <tbody>{file.rows.slice(0,50).map(r=><tr key={r.rowNumber} className="border-b"><td>{r.rowNumber}</td><td>{r.name}</td><td>{r.quantity}</td><td>{r.sellingPrice}</td></tr>)}</tbody>
        </table></div>
        {file.rows.length>50&&<p className="text-xs">Showing first 50 rows. All valid rows will be imported.</p>}
        <div className="flex gap-2">
          <Button disabled={busy||invalid.length>0} onClick={()=>update.mutate({kind:"append",source:"excel",fileDigest:file.digest,lines:file.rows.map(excelLine)})}>Append {file.rows.length} rows</Button>
          <Button variant="outline" disabled={busy} onClick={()=>setFile(null)}>Clear file</Button>
        </div>
      </>}
    </section>
    <div className="space-y-2">
      <h5 className="font-medium">Saved items</h5>
      <Input placeholder="Search saved items" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr className="border-b"><th className="p-2">Item</th><th>Category</th><th>Size / color</th><th>Qty</th><th>Selling price</th><th>Actions</th></tr></thead>
        <tbody>{filtered.slice(pageIndex*50,pageIndex*50+50).map(r=><tr key={r.rowNumber} className="border-b">
          <td className="p-2">{r.name}<span className="block text-xs text-muted-foreground">#{r.rowNumber} · {r.brand}</span></td>
          <td>{r.category}</td><td>{r.size} / {r.color}</td><td>{r.quantity}</td><td>{r.sellingPrice}</td>
          <td className="whitespace-nowrap"><Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setEdit(r.rowNumber);setEditVersion(record.version);setForm({name:r.name,category:r.category,brand:r.brand,size:r.size,color:r.color,sku:r.sku,barcode:r.barcode,imageUrls:[...r.imageUrls],quantity:String(r.quantity),sellingPrice:String(r.sellingPrice),description:r.description??""});}}>Edit</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={async()=>{
              if(await confirmAction({title:"Remove this item from the sack?",description:"Only the saved contents change. The sack cost stays the same.",confirmText:"Remove item",tone:"warning"})&&reviewIsCurrent())update.mutate({kind:"remove",rowNumber:r.rowNumber});
            }}>Remove</Button></td>
        </tr>)}</tbody>
      </table></div>
      {!filtered.length&&<p className="text-sm text-muted-foreground">No matching items.</p>}
      <div className="flex items-center gap-2 text-sm"><Button size="sm" variant="outline" disabled={pageIndex===0} onClick={()=>setPage(pageIndex-1)}>Previous</Button>
        <span>Page {pageIndex+1} of {Math.max(1,Math.ceil(filtered.length/50))}</span>
        <Button size="sm" variant="outline" disabled={(pageIndex+1)*50>=filtered.length} onClick={()=>setPage(pageIndex+1)}>Next</Button></div>
    </div>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice&&<p role="status" className="text-sm">{notice}</p>}
  </div>;
}
