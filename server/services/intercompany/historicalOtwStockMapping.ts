type Stock={id:number;companyId:number;code:string;name:string;uom:string;active:boolean;deletedAt:Date|null};
type Documents={
  stockCatalog:readonly Stock[];
  stockAliases:readonly {companyId:number;stockItemId:number;aliasCode:string}[];
  lines:readonly {line:{id:number;poId:number;stockItemId:number;itemName:string}}[];
};
export type HistoricalStockOverride =
  | {sourceStockItemId:number;action:"existing";targetStockItemId:number;evidence:string}
  | {sourceStockItemId:number;action:"create";code:string;name:string;evidence:string};

export type HistoricalStockAssignment = {
  originalPoLineId: number;
  erpStockItemId: number;
  erpCompanyId: number;
  originalItemName: string;
  historicalNameDiffers: boolean;
  originalCode?: string;
  originalMasterName?: string;
  reviewedMappingEvidence?: string;
  propertiesStockItemId: number | null;
  code: string;
  name: string;
  uom: string;
};
const norm=(v:string)=>v.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
const valid=(s:Stock)=>s.active&&!s.deletedAt&&Boolean(s.code.trim()&&s.name.trim()&&s.uom.trim());

/** Original destination IDs are authoritative. Only an exact code/alias + name/unit
 * match may reuse a Properties item. No matching solely by product description. */
export function historicalStockAssignments(d:Documents,poId:number,erpId:number,propertiesId:number,overrides:ReadonlyMap<number,HistoricalStockOverride>=new Map()):HistoricalStockAssignment[]{
  const lines=d.lines.filter(row=>row.line.poId===poId);
  if(!lines.length||lines.length>3000)throw new Error("Original PO lines missing or too numerous");
  const byId=new Map(d.stockCatalog.map(s=>[s.id,s]));
  const properties=d.stockCatalog.filter(s=>s.companyId===propertiesId);
  const targets=new Map<number,number>();
  const createdCodes=new Map<string,number>();
  return lines.map(({line})=>{
    const old=byId.get(line.stockItemId);
    if(!old||old.companyId!==erpId||!valid(old)||!line.itemName.trim())throw new Error("Original ERP stock item identity needs review: "+line.id);
    // The original FK is authoritative, not a historical display name. Keep
    // that original description in the linked lines and archive the drift.
    const override=overrides.get(old.id);
    const base={originalPoLineId:line.id,erpStockItemId:old.id,erpCompanyId:erpId,
      originalItemName:line.itemName,historicalNameDiffers:norm(old.name)!==norm(line.itemName),
      originalCode:old.code,originalMasterName:old.name};
    if(override){
      const evidence=override.evidence.trim();
      if(evidence.length<8||evidence.length>2000)throw new Error("Explicit article mapping requires documentary evidence");
      if(override.action==="existing"){
        const target=byId.get(override.targetStockItemId);
        if(!target||target.companyId!==propertiesId||!valid(target)||norm(target.uom)!==norm(old.uom))
          throw new Error("Reviewed Properties article has wrong owner, status or unit");
        return {...base,propertiesStockItemId:target.id,code:target.code,name:target.name,uom:target.uom,reviewedMappingEvidence:evidence};
      }
      const code=override.code.trim(),name=override.name.trim();
      if(!code||code.length>50||!name||name.length>500||/[\u0000-\u001f\u007f]/.test(code+name))
        throw new Error("Invalid reviewed new Properties article identity");
      if(properties.some(s=>norm(s.code)===norm(code))||d.stockAliases.some(a=>a.companyId===propertiesId&&norm(a.aliasCode)===norm(code)))
        throw new Error("Reviewed new code or alias is already present in Properties");
      return {...base,propertiesStockItemId:null,code,name,uom:old.uom,reviewedMappingEvidence:evidence};
    }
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
    return {...base,propertiesStockItemId:target?.id??null,code:target?.code??old.code,name:target?.name??old.name,uom:old.uom};
  }).sort((a,b)=>a.originalPoLineId-b.originalPoLineId);
}

/** Group plans may reuse a new Properties article only for identical verified
 * code/name/UOM across different tenants. Within one tenant, two distinct
 * original IDs are still ambiguous. Existing Properties aliases are also
 * checked across all selected rows. Return the affected original item IDs,
 * never resolve conflicting codes by name or whichever row happens to be first.
 */
export function groupHistoricalStockConflicts(assignments: readonly HistoricalStockAssignment[]): number[] {
  const groups = new Map<string, HistoricalStockAssignment[]>();
  const names = new Map<string, HistoricalStockAssignment[]>();
  const targetGroups = new Map<number, HistoricalStockAssignment[]>();
  for (const item of assignments) {
    const code = norm(item.code);
    const group = groups.get(code) ?? [];
    group.push(item);
    groups.set(code, group);
    const name = norm(item.name);
    const sameName = names.get(name) ?? [];
    sameName.push(item);
    names.set(name, sameName);
    if (item.propertiesStockItemId !== null) {
      const sameTarget = targetGroups.get(item.propertiesStockItemId) ?? [];
      sameTarget.push(item);
      targetGroups.set(item.propertiesStockItemId, sameTarget);
    }
  }
  const held = new Set<number>();
  const hold = (items: HistoricalStockAssignment[]) => items.forEach(a => held.add(a.erpStockItemId));
  for (const group of groups.values()) {
    const identities = new Set(group.map(a => JSON.stringify([norm(a.name), norm(a.uom), a.propertiesStockItemId])));
    const byCompany = new Map<number, Set<number>>();
    for (const item of group) {
      const ids = byCompany.get(item.erpCompanyId) ?? new Set<number>();
      ids.add(item.erpStockItemId);
      byCompany.set(item.erpCompanyId, ids);
    }
    if (identities.size !== 1 || [...byCompany.values()].some(ids => ids.size !== 1) && group.some(a=>!a.reviewedMappingEvidence)) hold(group);
  }
  for (const group of names.values()) {
    const codes = new Set(group.map(a => norm(a.code)));
    if (codes.size > 1 && group.some(a=>!a.reviewedMappingEvidence)) hold(group);
  }
  for (const group of targetGroups.values()) {
    if (new Set(group.map(a => norm(a.code))).size > 1) hold(group);
  }
  return [...held].sort((a,b) => a-b);
}

/** Explicit identity-preserving strategy, not a product-identity inference.
 * Reserve a separate zero-opening Properties article for every selected
 * original company/item ID. Never reuse a name or ambiguous original code.
 * Existing reviewed overrides take precedence. Fail on pre-existing reserved
 * codes rather than silently reusing a different article.
 */
export function preserveOriginalStockIdentities(d:Documents,sourceIds:readonly number[],propertiesId:number,reviewed:ReadonlyMap<number,HistoricalStockOverride>){
  const result=new Map(reviewed);
  const catalog=new Map(d.stockCatalog.map(s=>[s.id,s]));
  const reserved=new Set([...d.stockCatalog.filter(s=>s.companyId===propertiesId).map(s=>norm(s.code)),...d.stockAliases.filter(s=>s.companyId===propertiesId).map(s=>norm(s.aliasCode))]);
  for(const override of reviewed.values())if(override.action==="create")reserved.add(norm(override.code));
  for(const id of [...new Set(sourceIds)].sort((a,b)=>a-b)){
    if(result.has(id))continue;
    const original=catalog.get(id);
    if(!original||!valid(original)||original.companyId===propertiesId)continue; // existing per-line verifier holds it
    const prefix="HST-"+original.companyId+"-"+original.id+"-";
    const suffix=original.code.trim().replace(/[^A-Za-z0-9._-]/g,"_");
    const code=prefix+suffix.slice(0,50-prefix.length);
    if(code.length>50||reserved.has(norm(code)))throw new Error("Reserved historical article code already exists; review an explicit mapping for stock #"+id);
    reserved.add(norm(code));
    const name=original.name.replace(/[ \t\r\n]*[\t\r\n]+[ \t\r\n]*/g," ");
    result.set(id,{sourceStockItemId:id,action:"create",code,name,
      evidence:"Explicit preserve-original-identity strategy: company #"+original.companyId+", stock #"+id+"; "+(name===original.name?"original name and unit unchanged; no product merge.":"unit unchanged; no product merge. New master display whitespace normalized; historical descriptions retained.")});
  }
  return result;
}
