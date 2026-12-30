import React, {useState,useEffect} from 'react';
import {apiRequest} from '@/lib/queryClient';
const usd = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const money=(n:any)=>n==null?'—':usd.format(Number(n));
export default function ContainerMargins(){
 const [data,setData]=useState<any[]>(),[error,setError]=useState(''),[search,find]=useState(''),[from,start]=useState(''),[to,end]=useState(''),[key,toggle]=useState('profit'),[open,expand]=useState(''),[filter,choose]=useState('All');
 const [attempt,retry]=useState(0);
 useEffect(()=>{
   let active=true;
   setError('');
   apiRequest('GET','/api/suppliers/82/unified-ledger?report=container-margins')
    .then(r=>r.json()).then(v=>{
      if(v?.report!=='container-margins'||!Array.isArray(v.rows)) throw Error('Unexpected report response');
      if(active)setData(v.rows);
    }).catch(e=>{
      const code=Number(e?.status??e?.statusCode??String(e?.message).match(/\b[45]\d\d\b/)?.[0]);
      if(active)setError(code===403?'This report requires privileged Hassan Trading access and access to the factory and shops.':code===401?'Sign in again to view the report.':'Container report unavailable'+(code?' (HTTP '+code+')':'')+'. Please retry.');
    });
   return ()=>{active=false};
 },[attempt]);
 if(!data)return <div className="p-8">{error||'Matching factory invoices, bales and shop payments…'}{error&&<button className="border rounded-lg p-2 ml-4" onClick={()=>retry(n=>n+1)}>Retry</button>}</div>;
 const group=key==='combined'||key==='resale';
 const rows=data.filter(r=>(!from||r.sold_on>=from)&&(!to||r.sold_on<=to)&&[r.num,r.invoice,r.destination,r.refs].join(' ').toLowerCase().includes(search.toLowerCase())&&(filter==='All'||(filter==='Pending'?r[key]==null:Number(r[key])<0)));
 const ready=rows.filter(r=>r[key]!=null);
 const total=(k:string,list=rows)=>list.some(r=>r[k]!=null)?list.reduce((t,r)=>t+Number(r[k]||0),0):null;

 const fields=[['Container','num'],['Billed','billed'],['Invoice items','goods'],['Actual bales','actual'],['Duties paid','duty'],['Transport paid','transport'],...(group?[['External sale','revenue']]:[]),['Result','result']];
 const title=key==='profit'?'Invoice margin':key==='resale'?'External margin at invoice price':group?'Group contribution':'Factory profit';
 return <main className="p-5 space-y-5 max-w-[1600px] mx-auto">
 <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Beirut Factory → Hassan Trading · USD</div>
 <h1 className="text-3xl font-bold">Container profitability</h1>
 <div className="flex flex-wrap gap-2">{[['profit','Invoice price'],['factory','Factory · actual cost'],['resale','Group · invoice price'],['combined','Group · actual cost']].map(([v,t])=><button key={v} onClick={()=>toggle(v)} className={'rounded-lg px-4 py-2 text-sm font-medium '+(key===v?'bg-blue-600 text-white':'border')}>{t}</button>)}</div>
 <p className="text-sm">{key==='resale'?'External container sale − invoice items':group?'External container sale − actual bale costs':key==='factory'?'Factory bill − actual bale costs':'Factory bill − invoice item selling prices'} − shop duties − shop transport. Before other expenses and unallocated overhead. {group?'Invoice basis is a comparison only. Actual group contribution excludes internal bills. Retail sales without container attribution remain pending.':'Invoice price removes the goods margin. Select actual cost to include it.'}</p>
 <div className="flex flex-wrap gap-3 items-center text-sm">
 <input className="bg-background border rounded-lg p-2 min-w-56" placeholder="Container, invoice, shop or voucher" onChange={e=>find(e.target.value)}/>
 From <input className="bg-background border rounded-lg p-2" type="date" onChange={e=>start(e.target.value)}/> To <input className="bg-background border rounded-lg p-2" type="date" onChange={e=>end(e.target.value)}/>
 <select className="bg-background border rounded-lg p-2" onChange={e=>choose(e.target.value)}>{['All','Losses','Pending'].map(v=><option key={v}>{v}</option>)}</select></div>
 <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">{[[title,total(key,ready)],['Billed · all visible',total('billed')],['Shop duties · linked',total('duty')],['Shop transport · linked',total('transport')]].map(([label,value],i)=><div key={label} className={'rounded-xl border p-4 '+(!i?'bg-blue-500/10':'bg-card')}><div className="text-sm">{label}</div><div className="font-semibold tabular-nums text-xl mt-2">{money(value)}</div></div>)}</div>
 <div className="text-sm">{ready.length} of {rows.length} rows included in {title.toLowerCase()} · {rows.length-ready.length} pending. Select a row for payment references and coverage.</div>

 <div className="border rounded-xl overflow-auto max-h-[62vh]"><table className="w-full text-sm tabular-nums text-right whitespace-nowrap">
 <thead className="sticky top-0 bg-muted"><tr>{fields.map(([h])=><th key={h} className="p-3 first:text-left">{h}</th>)}</tr></thead>
 <tbody>{rows.map(r=><React.Fragment key={r.num}>
 <tr className="border-t hover:bg-muted/50 cursor-pointer" onClick={()=>expand(open===r.num?'':r.num)}>
 <td className="p-3 text-left"><button className="font-semibold text-blue-500">{open===r.num?'−':'+'} {r.num}</button><div className="text-xs text-muted-foreground">{r.sold_on} · {r.destination}</div></td>
 {fields.slice(1,-1).map(([,k])=><td className="p-3" key={k}>{money(r[k])}</td>)}
 <td className={'font-bold p-3 '+(r[key]==null?'text-amber-500':Number(r[key])<0?'text-red-500':'text-emerald-500')}>{r[key]==null?'Pending':money(r[key])}</td></tr>
 {open===r.num&&<tr><td colSpan={fields.length} className="p-4 text-left bg-muted/50 whitespace-normal leading-7">
 <b>{r.invoice}</b> · {r.n} bales · {r.missing} missing positive costs<br/>
 Offload duties {money(r.due)} · transport {money(r.fare)} · {r.ok?(r.revenue?'Direct sale, no shop offload':'Payments match recorded charges'):'Missing offload or unmatched payment'}<br/>
 Payment vouchers · {r.refs||'None linked'}<br/>
 Invoice margin {money(r.profit)} · Factory profit {money(r.factory)} · Group contribution {money(r.combined)}
 {r.revenue==null&&<div>No linked external container sale.</div>}
 </td></tr>}</React.Fragment>)}</tbody></table>
 {!rows.length&&<div className="p-6">No matching containers</div>}</div>
 <p className="text-xs text-muted-foreground">One row per shipment, grouped by last dispatch date. Split Mali shipment shown together. Actual costs use current factory bale records. Payment matching uses posted Duties and Transport fees vouchers named for the container in the receiving shop. A dash means unavailable. Zero means no matching charge recorded on a received container or direct sale.</p>
 </main>
}