/** Source-only PO reference allocation. The destination PO ID and number
 * remain unchanged. Reused invoice references remain in immutable history
 * and source-link original_po_number, not silently merged by reference. */
export function planHistoricalSourcePoNumbers(input:{
  selected:readonly {id:number;companyId:number;poNumber:string}[];
  existingProperties:readonly {poNumber:string}[];
}){
  const norm=(s:string)=>s.normalize("NFKC").trim().toLowerCase();
  const used=new Set(input.existingProperties.map(p=>norm(p.poNumber)));
  const counts=new Map<string,number>();
  for(const po of input.selected)counts.set(norm(po.poNumber),(counts.get(norm(po.poNumber))??0)+1);
  const result=new Map<number,string>();
  const ids=new Set<number>();
  // Reserve all original references first, so generated numbers cannot collide
  // with an original number that has not been processed yet.
  const originals=new Set(input.selected.map(po=>norm(po.poNumber)));
  for(const po of [...input.selected].sort((a,b)=>a.id-b.id)){
    if(!Number.isSafeInteger(po.id)||po.id<=0||!Number.isSafeInteger(po.companyId)||po.companyId<=0||ids.has(po.id)||!po.poNumber.trim()||po.poNumber.length>100)
      throw new Error("Invalid original PO identity");
    ids.add(po.id);
    let number=po.poNumber;
    if(counts.get(norm(number))!==1||used.has(norm(number))){
      const prefix="HPO-"+po.companyId+"-"+po.id;
      number=prefix;
      let n=0;
      while(used.has(norm(number))||originals.has(norm(number))){
        if(++n>10000)throw new Error("Cannot allocate unique source PO reference");
        number=prefix+"-"+n;
      }
    }
    used.add(norm(number));result.set(po.id,number);
  }
  return result;
}
