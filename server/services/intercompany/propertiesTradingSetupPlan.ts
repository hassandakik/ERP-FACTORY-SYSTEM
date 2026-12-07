/** Read-only provisioning model: dedicated account IDs are never inferred from
 * unrelated existing names, current credit balances or property ledgers. */
type Company={id:number;name:string;companyType:string;active:boolean;baseCurrency:string|null};
type Master={companyId:number;code:string;name:string};
type Ledger=Master&{id:number};
type Supplier=Master&{id:number;deleted:boolean};
type ExistingPolicy={sourceCompanyId:number;destinationCompanyId:number;relationshipType:string};
export type TradingLedgerSpec={companyId:number;code:string;name:string;accountType:"Asset"|"Liability"|"Income"|"Expense";openingBalance:"0.00";openingBalanceSide:"Dr"|"Cr"};
const norm=(s:string)=>s.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
export function planDedicatedPropertiesTradingSetup(input:{
  propertiesId:number;destinationIds:readonly number[];companies:readonly Company[];
  ledgerMasters:readonly Ledger[];supplierMasters:readonly Supplier[];policies:readonly ExistingPolicy[];
}){
  const source=input.companies.find(c=>c.id===input.propertiesId);
  const destinations=[...new Set(input.destinationIds)].sort((a,b)=>a-b);
  if(!source||!source.active||source.companyType!=="properties"||source.baseCurrency!=="USD"||
    destinations.length===0||destinations.length!==input.destinationIds.length||destinations.includes(source.id))
    throw new Error("Verified Properties and distinct ERP destinations required");
  const heldReasons:string[]=[];
  const ledger=(companyId:number,code:string,name:string,accountType:TradingLedgerSpec["accountType"]):TradingLedgerSpec=>({
    companyId,code,name,accountType,openingBalance:"0.00",openingBalanceSide:accountType==="Asset"||accountType==="Expense"?"Dr":"Cr"
  });
  // Canonical purchase/COGS codes retain the established accounting classifications.
  const common={
    purchase:ledger(source.id,"PURCHASES","Purchases — centralized container trading","Expense"),
    sales:ledger(source.id,"SALES","Sales — centralized container trading","Income"),
    cost:ledger(source.id,"COGS","Cost of goods sold — centralized container trading","Expense"),
    charges:ledger(source.id,"PCT-CHARGES","Container charges accrued — centralized trading","Liability"),
  };
  const pairs=destinations.map(companyId=>{
    const c=input.companies.find(c=>c.id===companyId);
    if(!c||!c.active||c.companyType!=="erp"||c.baseCurrency!=="USD")throw new Error("Noneligible ERP destination "+companyId);
    if(input.policies.some(p=>p.sourceCompanyId===source.id&&p.destinationCompanyId===companyId&&p.relationshipType==="container_trade"))
      heldReasons.push("existing-policy-requires-explicit-review:"+companyId);
    const partner={companyId,code:"PCT-SUP-"+source.id,name:source.name,openingBalance:"0.00" as const};
    if(input.supplierMasters.some(s=>s.companyId===companyId&&(norm(s.code)===norm(partner.code)||(!s.deleted&&norm(s.name)===norm(partner.name)))))
      heldReasons.push("existing-partner-supplier-requires-review:"+companyId);
    return {companyId,companyName:c.name,partner,
      receivable:ledger(source.id,"PCT-AR-"+companyId,c.name+" — Properties container receivable","Asset"),
      payable:ledger(companyId,"PCT-AP-"+source.id,"Properties trading payable control (supplier subledger is authoritative)","Liability"),
      git:ledger(companyId,"PCT-GIT-"+source.id,"Goods in transit — Properties trading","Asset")};
  });
  const ledgers=[...Object.values(common),...pairs.flatMap(p=>[p.receivable,p.payable,p.git])];
  for(const a of ledgers)if(input.ledgerMasters.some(l=>l.companyId===a.companyId&&(norm(l.code)===norm(a.code)||norm(l.name)===norm(a.name))))
    heldReasons.push("existing-ledger-requires-explicit-review:"+a.companyId+":"+a.code);
  return {propertiesId:source.id,common,pairs,ledgers,heldReasons:[...new Set(heldReasons)].sort(),
    counts:{ledgers:ledgers.length,suppliers:pairs.length,relationships:pairs.length},openingBalanceWrites:"0.00",
    automaticRepairEnabled:false as const,postingAuthorized:false as const};
}
