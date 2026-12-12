import { describe, expect, it } from "vitest";
import { planPropertiesParentTopology, assertAcyclicCompanyTopology, type ParentCompany } from "../server/services/intercompany/prepare-parent-cutover-plan/parentCutoverTopology";

const company=(id:number,type="erp",parentCompanyId:number|null=null,active=true):ParentCompany=>({id,name:"Company "+id,companyType:type,parentCompanyId,active,baseCurrency:"USD"});
const companies=[company(1),company(7,"erp",1),company(8,"erp",1),company(10,"supplier_partner",1),company(13,"properties"),company(17),company(18,"retail",null,false)];
const decisions=[
  {companyId:7,action:"reparent" as const,evidence:"Approved ERP purchasing destination"},
  {companyId:8,action:"reparent" as const,evidence:"Approved ERP purchasing destination"},
  {companyId:10,action:"keep" as const,evidence:"Separate supplier partner accounting retained"},
];
const input={companies,formerParentId:1,propertiesId:13,globalParentValue:"1",authorizedCompanyIds:companies.map(c=>c.id),childDecisions:decisions};

describe("Properties Phase 5 topology",()=>{
  it("reparents only explicitly reviewed ERP children and leaves unrelated companies and GC alone",()=>{
    const result=planPropertiesParentTopology(input);
    expect(result.heldReasons).toEqual([]);
    expect(result.enrolledCompanyIds).toEqual([1,7,8]);
    expect(result.changes).toEqual([{companyId:1,oldParentId:null,newParentId:13},{companyId:7,oldParentId:1,newParentId:13},{companyId:8,oldParentId:1,newParentId:13}]);
    expect(result.topologyAfter.find(c=>c.id===10)?.parentCompanyId).toBe(1);
    expect(result.unchangedCompanyIds).toEqual([10,13,17,18]);
    expect(result.globalParentAfter).toBe("13");
    expect(result.postingAuthorized).toBe(false);
  });
  it("detaches Properties before attaching the former parent when needed",()=>{
    const result=planPropertiesParentTopology({...input,companies:companies.map(c=>c.id===13?{...c,parentCompanyId:1}:c)});
    expect(result.changes[0]).toEqual({companyId:13,oldParentId:1,newParentId:null});
    expect(result.topologyAfter.find(c=>c.id===13)?.parentCompanyId).toBeNull();
  });
  it("holds missing decisions and refuses unrelated/non-ERP enrollment",()=>{
    expect(planPropertiesParentTopology({...input,childDecisions:decisions.slice(0,2)}).heldReasons).toEqual(["missing-child-decision:10"]);
    expect(planPropertiesParentTopology({...input,childDecisions:decisions.map(d=>d.companyId===10?{...d,action:"reparent"}:d)}).heldReasons).toContain("non-eligible-child:10");
    expect(()=>planPropertiesParentTopology({...input,childDecisions:[...decisions,{companyId:17,action:"reparent",evidence:"Not an old child"}]})).toThrow();
  });
  it("rejects cycles, missing ancestors, incomplete authorization and a conflicting global parent",()=>{
    expect(()=>assertAcyclicCompanyTopology([company(1,"erp",7),company(7,"erp",1)])).toThrow();
    expect(()=>assertAcyclicCompanyTopology([company(1,"erp",7)])).toThrow();
    expect(()=>planPropertiesParentTopology({...input,authorizedCompanyIds:[1,7,8,13]})).toThrow();
    expect(()=>planPropertiesParentTopology({...input,globalParentValue:"17"})).toThrow();
  });
});
