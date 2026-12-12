import {describe,it,expect} from "vitest";
import {projectCutoverOtw,type CutoverOtwRow} from "../server/services/accounting/erp-net-position-otw/propertiesCutoverOtwProjection";
const row:CutoverOtwRow={tradeId:1,containerId:99,sourceCompanyId:13,destinationCompanyId:7,state:"active",originKind:"historical-po",batchState:"confirmed",
 cutoverDate:"2026-12-07",receiptDate:null,cancelDate:null,originalCompanyId:7,originalImportDate:"2026-10-01",originalCost:"100.00",
 periodicMode:"legacy-periodic",capitalizationMode:null,revisionDelta:"0.00"};
describe("cutover OTW projection",()=>{
 it("preserves original destination as-of valuation, not future source ownership",()=>{
  expect(projectCutoverOtw(7,"2026-12-06",[row]).additionalUsd).toBe("100.00");
  expect(projectCutoverOtw(13,"2026-12-06",[row]).excludedPhysicalIds).toEqual([99]);
  expect(projectCutoverOtw(7,"2026-09-30",[row]).additionalUsd).toBe("0.00");
 });
 it("counts periodic historical destination only until receipt or cancellation",()=>{
  const revised={...row,revisionDelta:"10.25"};
  expect(projectCutoverOtw(7,"2026-12-08",[revised]).additionalUsd).toBe("110.25");
  expect(projectCutoverOtw(13,"2026-12-08",[revised]).excludedPhysicalIds).toEqual([99]);
  const received={...revised,receiptDate:"2026-12-09"};
  expect(projectCutoverOtw(7,"2026-12-09",[received]).additionalUsd).toBe("0.00");
  expect(projectCutoverOtw(13,"2026-12-09",[received]).excludedPhysicalIds).toEqual([99]);
  const canceled={...revised,state:"canceled",cancelDate:"2026-12-09"};
  expect(projectCutoverOtw(7,"2026-12-08",[canceled]).additionalUsd).toBe("110.25");
  expect(projectCutoverOtw(7,"2026-12-09",[canceled]).additionalUsd).toBe("0.00");
  expect(projectCutoverOtw(13,"2026-12-09",[canceled]).excludedPhysicalIds).toEqual([]);
 });
 it("never adds computed OTW over a ledger GIT purchase or ordinary linked resale",()=>{
  expect(projectCutoverOtw(7,"2026-12-08",[{...row,periodicMode:null,capitalizationMode:"direct-git"}]).additionalUsd).toBe("0.00");
  expect(projectCutoverOtw(7,"2026-12-08",[{...row,originKind:"excel"}]).additionalUsd).toBe("0.00");
  expect(projectCutoverOtw(13,"2026-12-08",[{...row,originKind:"excel"}]).excludedPhysicalIds).toEqual([99]);
 });
 it("refuses missing or duplicated provenance",()=>{
  expect(()=>projectCutoverOtw(7,"2026-12-08",[{...row,originalCost:null}])).toThrow();
  expect(()=>projectCutoverOtw(7,"2026-12-08",[row,row])).toThrow();
 });
});
