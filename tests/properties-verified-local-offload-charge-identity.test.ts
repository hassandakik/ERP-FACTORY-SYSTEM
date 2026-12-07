import { describe,expect,it } from "vitest";
import { verifiedLocalOffloadChargeIdentity,reconcileVerifiedLocalOffloadChargeIds } from "../server/services/containers/offload-lifecycle/verifiedLocalOffloadChargeIdentity";

describe("verified local Factory offload charge identities",()=>{
  const identity=verifiedLocalOffloadChargeIdentity(7,123,"FD-5-2-1");
  const id=(id:number,phase:string)=>({id,sourceId:identity.prefix+phase});
  it("matches exact physical container ID, not adjacent containers or parent companies",()=>{
    expect(identity.prefix).toBe("7:123:");
    expect(identity.numbers).toContain("DUTY-FD-5-2-1-123");
    const re=new RegExp(identity.additionalPattern);
    expect(re.test("CHG-FD-5-2-1-123-0")).toBe(true);
    expect(re.test("CHG-FD-5-2-10-123-0")).toBe(false);
    expect(re.test("CHG-FD-5-2-1-1230-0")).toBe(false);
    expect(()=>verifiedLocalOffloadChargeIdentity(7,123,"FD-5-2-%")).toThrow();
  });
  it("uses distinct current source markers; permits a no-charge offload",()=>{
    expect(reconcileVerifiedLocalOffloadChargeIds(identity.prefix,[id(9,"duties"),id(3,"0:additional"),id(4,"transport")],[3,9])).toEqual([3,4,9]);
    expect(reconcileVerifiedLocalOffloadChargeIds(identity.prefix,[],[])).toEqual([]);
  });
  it("holds unmarked, duplicate or cross-company charge evidence",()=>{
    expect(()=>reconcileVerifiedLocalOffloadChargeIds(identity.prefix,[id(9,"duties")],[9,10])).toThrow(/missing its durable/);
    expect(()=>reconcileVerifiedLocalOffloadChargeIds(identity.prefix,[id(9,"duties"),id(10,"duties")],[])).toThrow(/Ambiguous/);
    expect(()=>reconcileVerifiedLocalOffloadChargeIds(identity.prefix,[id(9,"duties"),id(9,"office")],[])).toThrow(/Ambiguous/);
    expect(()=>reconcileVerifiedLocalOffloadChargeIds(identity.prefix,[{id:9,sourceId:"1:123:duties"}],[])).toThrow(/Ambiguous/);
    expect(()=>reconcileVerifiedLocalOffloadChargeIds(identity.prefix,[{id:9,sourceId:"7:1230:duties"}],[])).toThrow(/Ambiguous/);
    expect(()=>reconcileVerifiedLocalOffloadChargeIds(identity.prefix,[id(9,"purchase")],[])).toThrow(/Ambiguous/);
  });
});
