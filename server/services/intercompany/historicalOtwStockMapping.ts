import type { CutoverBaseline } from "./supplierTransferPlan";
type Documents = CutoverBaseline["data"]["documents"];
type Stock = Documents["stockCatalog"][number];

export type HistoricalStockAssignment = {
  originalPoLineId: number;
  erpStockItemId: number;
  propertiesStockItemId: number | null;
  code: string;
  name: string;
  uom: string;
};
const norm=(v:string)=>v.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
const valid=(s:Stock)=>s.active&&!s.deletedAt&&Boolean(s.code.trim()&&s.name.trim()&&s.uom.trim());

/** Original destination IDs are authoritative. Only an exact code/alias + name/unit
 * match may reuse a Properties item. No matching solely by product description. */
export function historicalStockAssignments(d:Documents,poId:number,erpId:number,propertiesId:number):HistoricalStockAssignment[]{
  const lines=d.lines.filter(row=>row.line.poId===poId);
  if(!lines.length||lines.length>3000)throw new Error("Original PO lines missing or too numerous");
  const byId=new Map(d.stockCatalog.map(s=>[s.id,s]));
  const properties=d.stockCatalog.filter(s=>s.companyId===propertiesId);
  const targets=new Map<number,number>();
  const createdCodes=new Map<string,number>();
  return lines.map(({line})=>{
    const old=byId.get(line.stockItemId);
    if(!old||old.companyId!==erpId||!valid(old)||norm(old.name)!==norm(line.itemName))throw new Error("Original ERP stock item identity needs review: "+line.id);
    const code=norm(old.code);
    const aliasRows=d.stockAliases.filter(a=>a.companyId===propertiesId&&norm(a.aliasCode)===code);
    if(aliasRows.some(a=>byId.get(a.stockItemId)?.companyId!==propertiesId))throw new Error("Invalid Properties stock alias");
    const ids=new Set([...properties.filter(s=>norm(s.code)===code).map(s=>s.id),...aliasRows.map(a=>a.stockItemId)]);
    if(ids.size>1)throw new Error("Ambiguous Properties stock identity: "+old.code);
    const target=ids.size?byId.get([...ids][0]):undefined;
    if(ids.size&&!target)throw new Error("Missing Properties stock identity");
    if(target&&(!valid(target)||norm(target.name)!==norm(old.name)||norm(target.uom)!==norm(old.uom)))throw new Error("Conflicting Properties stock identity: "+old.code);
    if(target){
      const previous=targets.get(target.id);
      if(previous!==undefined&&previous!==old.id)throw new Error("Multiple ERP articles map to one Properties item");
      targets.set(target.id,old.id);
    }else{
      // Same-name different-code products may be distinct, but do not create a
      // duplicate until the owner has reviewed the identity.
      if(properties.some(s=>norm(s.name)===norm(old.name)))throw new Error("Existing same-name Properties stock requires explicit code mapping: "+old.code);
      const previous=createdCodes.get(code);
      if(previous!==undefined&&previous!==old.id)throw new Error("Ambiguous ERP stock code");
      createdCodes.set(code,old.id);
    }
    return {originalPoLineId:line.id,erpStockItemId:old.id,propertiesStockItemId:target?.id??null,code:old.code,name:old.name,uom:old.uom};
  }).sort((a,b)=>a.originalPoLineId-b.originalPoLineId);
}
