import { describe, expect, it, vi } from "vitest";
import type { DbTransaction } from "../server/db";
import {
  assertTestCutoverDatabase, cutoverWriterIsRehearsal, testCutoverTarget,
  TEST_CUTOVER_ENABLE, withAuthorizedTestCutoverWriter,
} from "../server/services/intercompany/propertiesTestCutoverAuthority";

const config = {
  PROPERTIES_TEST_CUTOVER_ENABLE: TEST_CUTOVER_ENABLE,
  PROPERTIES_TEST_CUTOVER_DATABASE: "erp_test_copy",
  PROPERTIES_TEST_CUTOVER_SOURCE_DATABASE: "erp_live",
  DATABASE_URL: "postgresql://user:password@localhost/erp_test_copy",
};
const actor={userId:"reviewer",username:"reviewer",role:"Developer"};

describe("Permanent Properties transfer test-only authority",()=>{
  it("is disabled by default and requires an explicitly different database",()=>{
    expect(testCutoverTarget({})).toBeNull();
    expect(testCutoverTarget({...config,PROPERTIES_TEST_CUTOVER_ENABLE:"true"})).toBeNull();
    expect(testCutoverTarget({...config,PROPERTIES_TEST_CUTOVER_SOURCE_DATABASE:"erp_test_copy"})).toBeNull();
    expect(testCutoverTarget({...config,DATABASE_URL:"postgresql://user:password@localhost/erp_live"})).toBeNull();
    expect(testCutoverTarget({...config,DATABASE_URL:"https://localhost/erp_test_copy"})).toBeNull();
    expect(testCutoverTarget(config)).toBe("erp_test_copy");
    expect(()=>assertTestCutoverDatabase("erp_live",config)).toThrow(/disabled/);
    expect(assertTestCutoverDatabase("erp_test_copy",config)).toBe("erp_test_copy");
  });
  it("cannot reuse a test-write capability on another transaction or after completion",async()=>{
    vi.stubEnv("NODE_ENV","production");
    for(const [key,value] of Object.entries(config))vi.stubEnv(key,value);
    const tx={execute:vi.fn().mockResolvedValueOnce({rows:[{db:"erp_test_copy"}]})
      .mockResolvedValueOnce({rows:[{username:"reviewer",active:true,role:null}]})
      .mockResolvedValueOnce({rows:[{role:"Developer"}]})} as unknown as DbTransaction;
    const other={} as DbTransaction;
    try{
      expect(()=>cutoverWriterIsRehearsal(tx,actor)).toThrow(/disabled/);
      const result=await withAuthorizedTestCutoverWriter(tx,actor,async(username,database)=>{
        expect(username).toBe("reviewer");
        expect(database).toBe("erp_test_copy");
        expect(cutoverWriterIsRehearsal(tx,actor)).toBe(false);
        expect(()=>cutoverWriterIsRehearsal(other,actor)).toThrow(/disabled/);
        expect(()=>cutoverWriterIsRehearsal(tx,{...actor,role:"Owner"})).toThrow(/Developer/);
        return "checked";
      });
      expect(result).toBe("checked");
      expect(()=>cutoverWriterIsRehearsal(tx,actor)).toThrow(/disabled/);
    }finally{vi.unstubAllEnvs();}
  });
  it("rejects a mismatched actual database and revoked or inactive accounts before granting writes",async()=>{
    for(const [key,value] of Object.entries(config))vi.stubEnv(key,value);
    const work=vi.fn(async()=>true);
    try{
      for(const [db,active,role] of [["erp_live",true,"Developer"],["erp_test_copy",false,"Developer"],["erp_test_copy",true,"Owner"]] as const){
        const tx={execute:vi.fn().mockResolvedValueOnce({rows:[{db}]})
          .mockResolvedValueOnce({rows:[{username:"reviewer",active,role:null}]})
          .mockResolvedValueOnce({rows:[{role}]})} as unknown as DbTransaction;
        await expect(withAuthorizedTestCutoverWriter(tx,actor,work)).rejects.toThrow();
      }
      expect(work).not.toHaveBeenCalled();
    }finally{vi.unstubAllEnvs();}
  });
});
