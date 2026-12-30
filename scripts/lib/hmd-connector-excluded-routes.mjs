import assert from "node:assert/strict";
import { ACCESS_MANIFEST, MANIFESTS, blob, sourceBlob, undoRouteDelta } from "./hmd-connector-contract.mjs";

// Routes the ERP added that must never become a connector tool. Their rows are pinned
// here in full, and removing exactly those rows must restore the earlier reviewed bytes.
function verifyExcludedRoutes(review,earlier,read,base,rows){
  assert.equal(review.enabled,false);
  assert.equal(review.base,base);
  const ids=rows.map(row=>row.id);
  assert.deepEqual(review.ids,ids);
  assert.deepEqual(review.sources.map(entry=>entry.path),[ACCESS_MANIFEST]);
  const text=read(ACCESS_MANIFEST);
  assert.equal(blob(text),review.sources[0].blobSha);
  assert.deepEqual(JSON.parse(text).routes.filter(row=>ids.includes(row.id)),rows);
  const prior=undoRouteDelta(text,true,{additions:review.ids,guardChanges:[]});
  assert.equal(blob(prior),sourceBlob(earlier,ACCESS_MANIFEST));
  return {
    read:file=>file===ACCESS_MANIFEST?prior:read(file),
    apply(lock,reconciliation){
      for(const evidence of [lock,reconciliation])evidence.sources.find(entry=>entry.path===ACCESS_MANIFEST).blobSha=review.sources[0].blobSha;
      reconciliation.accessRegistrations+=rows.length;
      reconciliation.reviewedAdditions+=rows.length;
    },
  };
}

// Private, default-disabled read-only diagnostic.
const RETURN_REPLAY_PREVIEW={
  id:"GET /api/intercompany-container-trading/linked-trades/:tradeId/partial-return-replay-preview#1",
  guards:"requireAuth > <anonymous> > <anonymous> > validateRequest > handlePreview",
  auth:"session",companyScope:"active-company",roles:{session:{allow:["Developer","Owner"]}},permission:"none"
};
export const verifyPartialReturnReplayPreviewDelta=(review,earlier,read)=>verifyExcludedRoutes(review,earlier,read,earlier.base,[RETURN_REPLAY_PREVIEW]);

// Private, default-disabled mutation.
const RETURN_REPLAY_APPLY={
  id:"POST /api/intercompany-container-trading/linked-trades/:tradeId/partial-return-replay-apply#1",
  guards:"requireAuth > <anonymous> > <anonymous> > <anonymous> > <anonymous> > <anonymous> > <anonymous> > <anonymous> > validateRequest > handleApply",
  auth:"session",companyScope:"active-company",roles:{session:{allow:["Developer","Owner"]}},
  permission:["mod_accounting","act_create_voucher","act_adjust_stock","fld_cost_price"]
};
export const verifyPartialReturnReplayApplyDelta=(review,earlier,read)=>verifyExcludedRoutes(review,earlier,read,earlier.base,[RETURN_REPLAY_APPLY]);

// Exact self-only identity check, no role mutation.
const JNAH_SELF_ROLE_READ={
  id:"GET /api/auth/me/jnah-correction-memberships#1",
  guards:"requireAuth > <anonymous> > validateRequest > readOwnCorrectionMemberships",
  auth:"session",companyScope:"context-optional",roles:{session:{allow:["Developer"]}},permission:"none"
};
const LATER_BASE="e0c712077443f5f70c45c0f2657d236311d5b734";
export const verifyJnahSelfRoleReadDelta=(review,earlier,read)=>verifyExcludedRoutes(review,earlier,read,LATER_BASE,[JNAH_SELF_ROLE_READ]);

// The interactive pause switch (#4462) and one stock transfer draft save (#4451) stay ERP screens, and six
// transfer routes gained the shortage question (c4ee923e67). Undoing exactly that restores both reviewed manifests.
const TRANSFER_CONFIRMATION="transferConfirmation > ";
const PAUSE_AND_DRAFT_ROWS=[
  {id:"GET /api/auth/system-availability#1",guards:"<anonymous>",auth:"public",companyScope:"context-optional",roles:"any",permission:"none"},
  {id:"POST /api/admin/system-availability#1",guards:"requireAuth > <anonymous> > validateRequest > <anonymous>",auth:"session",companyScope:"active-company",roles:{session:{allow:["Developer"]}},permission:"none"},
  {id:"POST /api/stock-transfers/:transferId/draft-revisions#1",guards:"requireAuth > requireNonPOS > <anonymous> > validateRequest > <anonymous>",auth:"session",companyScope:"active-company",roles:{session:{deny:["POS"]}},permission:["mod_inventory","act_transfer_stock"],policies:["permissions-v2","shared-factory-access"]},
];
const PAUSE_MOUNT='    "USE / [systemAvailabilityBoundary]",\n';
// The pause also checks every request once, as one added middleware line.
function withoutPauseMount(text){
  assert.equal(text.split(PAUSE_MOUNT).length,2,"Reviewed pause middleware not found once");
  const count=JSON.parse(text).middlewareMountCount;
  return text.replace(PAUSE_MOUNT,"").replace('"middlewareMountCount": '+count,'"middlewareMountCount": '+(count-1));
}
export function verifyTransferConfirmationDelta(review,accessReview,routeReview,read){
  assert.equal(review.enabled,false);
  assert.equal(review.base,LATER_BASE);
  const ids=PAUSE_AND_DRAFT_ROWS.map(row=>row.id);
  assert.deepEqual(review.ids,ids);
  assert.deepEqual(JSON.parse(read(ACCESS_MANIFEST)).routes.filter(row=>ids.includes(row.id)),PAUSE_AND_DRAFT_ROWS);
  assert.equal(review.guardChanges.length,6);
  for(const change of review.guardChanges)
    assert.equal(change.current.replace(TRANSFER_CONFIRMATION,"").replace("authorizeDraftEdit > ",""),change.previous,change.id);
  const prior=new Map();
  // The route manifest holds only the pause routes; the rest are reviewed entries in config/ratchets.json.
  for(const [file,access,earlier] of [[...MANIFESTS[0],routeReview],[...MANIFESTS[1],accessReview]]){
    const text=read(file);
    assert.equal(blob(text),sourceBlob(review,file));
    const restored=access
      ?undoRouteDelta(text,access,{additions:ids,guardChanges:review.guardChanges})
      :withoutPauseMount(undoRouteDelta(text,access,{additions:ids.slice(0,2),guardChanges:[]}));
    assert.equal(blob(restored),sourceBlob(earlier,file));
    prior.set(file,restored);
  }
  return {
    read:file=>prior.get(file)??read(file),
    apply(lock,reconciliation,navigation){
      for(const change of review.sourceChanges){
        const source=navigation.sources.find(entry=>entry.path===change.path);
        assert.equal(source?.blobSha,change.previousBlobSha,change.path);
        source.blobSha=change.blobSha;
      }
      for(const [file] of MANIFESTS)for(const evidence of [lock,reconciliation])evidence.sources.find(entry=>entry.path===file).blobSha=sourceBlob(review,file);
      reconciliation.baselineRegistrations+=2;
      reconciliation.accessRegistrations+=ids.length;
      reconciliation.reviewedAdditions+=1;
      reconciliation.reviewedGuardReplacements+=review.guardChanges.length;
    },
  };
}
