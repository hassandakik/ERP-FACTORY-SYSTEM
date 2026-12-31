import assert from "node:assert/strict";
import { createHash } from "node:crypto";

function requireCondition(ok,message){if(!ok)throw new Error(message)}

function reconcileRoutes(baseline,access,ratchets){
 const allowances=ratchets.ratchets?.["ci-ratchet-allowances"];
 requireCondition(Array.isArray(baseline.routes)&&baseline.routeCount===baseline.routes.length&&Array.isArray(access.routes)&&access.routeCount===access.routes.length,"Invalid ERP route snapshots");
 requireCondition(Array.isArray(allowances?.routeManifestAdditions)&&Array.isArray(allowances?.routeManifestReplacements)&&Array.isArray(allowances?.routeManifestMountAdditions),"Missing reviewed route deltas");
 const actual=access.routes.map(x=>x.id.replace(/#\d+$/,"")+" ["+x.guards+"]");
 const additions=new Map(allowances.routeManifestAdditions.map(s=>[s,1]));
 requireCondition(additions.size===allowances.routeManifestAdditions.length,"Duplicate reviewed addition");
 const replacements=allowances.routeManifestReplacements.map(r=>({...r,remaining:1}));
 const count=(list,item)=>list.filter(s=>s===item).length;
 for(const s of additions.keys())requireCondition(count(actual,s)===count(baseline.routes,s)+1,"Unexpected addition multiplicity");
 for(const r of replacements){
  requireCondition(r.expected!==r.actual&&count(actual,r.expected)===count(baseline.routes,r.expected)-1&&count(actual,r.actual)===count(baseline.routes,r.actual)+1,"Unexpected replacement multiplicity");
 }
 const normalized=[];
 for(const raw of actual){
  const change=replacements.find(r=>r.remaining&&r.actual===raw);
  const entry=change?(change.remaining=0,change.expected):raw;
  if(additions.get(entry)){additions.set(entry,0);continue}
  normalized.push(entry);
 }
 requireCondition([...additions.values()].every(x=>x===0)&&replacements.every(x=>!x.remaining),"Unconsumed reviewed route delta");
 requireCondition(JSON.stringify(normalized)===JSON.stringify(baseline.routes),"ERP route registrations or registration order drifted");
 return {baselineRegistrations:baseline.routes.length,accessRegistrations:actual.length,reviewedAdditions:additions.size,reviewedGuardReplacements:replacements.length,reviewedMountAdditions:allowances.routeManifestMountAdditions.length,unexplainedRouteDifferences:0,exactRegistrationOrder:true,status:"static_reconciled"};
}

function checkConnectorContract({pin,sourceLock,navigation,permissionSources,reconciliation,baseline,access,ratchets,blobSha}){
 requireCondition(pin.schemaVersion===1&&pin.repository==="hassandakik/hmd-system-connector"&&/^[a-f0-9]{40}$/.test(pin.connectorCommit),"Invalid connector pin");
 requireCondition(sourceLock.erpRepository==="hassandakik/ERP-FACTORY-SYSTEM"&&/^[a-f0-9]{40}$/.test(sourceLock.erpCommit),"Invalid ERP audit pin");
 requireCondition([navigation,permissionSources,reconciliation].every(x=>x.erpCommit===sourceLock.erpCommit),"Connector evidence uses inconsistent ERP revisions");
 requireCondition([sourceLock.sources,navigation.sources,permissionSources.files,reconciliation.sources].every(Array.isArray),"Missing connector source evidence");
 const selected=new Map();
 for(const record of [...sourceLock.sources,...navigation.sources,...permissionSources.files,...reconciliation.sources]){
  const {path,blobSha:sha}=record;
  requireCondition(typeof path==="string"&&/^(?:config|shared|server|client)\/[A-Za-z0-9_./-]+$/.test(path)&&!path.split("/").includes("..")&&/^[a-f0-9]{40}$/.test(sha),"Invalid connector source record");
  if(selected.has(path))requireCondition(selected.get(path)===sha,"Conflicting source evidence: "+path);
  selected.set(path,sha);
 }
 for(const path of ["config/route-manifest.json","config/route-access-manifest.json","config/ratchets.json","shared/permissions-v2-page-catalog.json","shared/access-control-v2-route-review.json","shared/effectivePermissions.ts","server/aiAgentToolsModel.ts"])requireCondition(selected.has(path),"Required compatibility source missing: "+path);
 const changed=[];
 for(const [path,expected] of selected){
  // Ratchets also contain unrelated test/architecture baselines; verify only
  // their reviewed route delta semantics below rather than blocking those changes.
  if(path==="config/ratchets.json")continue;
  let actual;try{actual=blobSha(path)}catch{actual=null}
  if(actual!==expected)changed.push(path);
 }
 requireCondition(changed.length===0,"HMD connector contract drift; update connector evidence and pin before merging: "+changed.join(", "));
 const result=reconcileRoutes(baseline,access,ratchets);
 for(const [k,v] of Object.entries(result))requireCondition(reconciliation[k]===v,"HMD connector reviewed route delta drift: "+k);
 return {checkedSources:selected.size-1,reviewedRouteAdditions:result.reviewedAdditions,reviewedGuardReplacements:result.reviewedGuardReplacements,connectorCommit:pin.connectorCommit};
}

// Two-step sign-in (ERP 3.36.0) is a reviewed, non-tool auth exclusion: it
// adds three public sign-in steps and tightens four passkey guards. Undoing
// exactly those changes must restore the attendance-era manifest bytes, so any
// other route change still needs new connector evidence.
const SIGN_IN_ID=/^(POST \/api\/auth\/(2fa\/(enroll\/start|enroll\/confirm|verify)|passkey\/(register\/options|register\/verify|authenticate\/verify))|DELETE \/api\/auth\/passkey\/:id)#1$/;
const MANIFESTS=[["config/route-manifest.json",false],["config/route-access-manifest.json",true]];

function sourceBlob(review,file){
  const source=review.sources.find(entry=>entry.path===file);
  assert.ok(source,"Missing reviewed source: "+file);
  return source.blobSha;
}

function manifestRowKey(value,access){
  if(!value.endsWith(","))return null;
  if(access?!value.startsWith('{"id":'):!/^"[A-Z]+ \//.test(value))return null;
  const row=JSON.parse(value.slice(0,-1));
  return access?row.id:row.split(" [")[0];
}

function guardText(id,guards,access){
  return access?'{"id":"'+id+'","guards":"'+guards+'"':'"'+id.slice(0,-2)+" ["+guards+']"';
}

function undoRouteDelta(text,access,review){
  const additions=review.additions.map(id=>access?id:id.slice(0,-2));
  const removed=[];
  let prior=text.split("\n").filter(line=>{
    const key=manifestRowKey(line.trim(),access);
    if(!additions.includes(key))return true;
    removed.push(key);
    return false;
  }).join("\n");
  assert.deepEqual(removed,additions);
  for(const change of review.guardChanges){
    const current=guardText(change.id,change.current,access);
    assert.equal(prior.split(current).length,2,"Reviewed guard change not found once: "+change.id);
    prior=prior.replace(current,guardText(change.id,change.previous,access));
  }
  const count=JSON.parse(text).routeCount;
  return prior.replace('"routeCount": '+count+',','"routeCount": '+(count-additions.length)+',');
}

// earlier: the older reviewed deltas, newest first. Each manifest must undo to
// the bytes recorded by the newest earlier review that covers it.
export function verifySignInDelta(review,earlier,read){
  return verifyReviewedRouteDelta(review,earlier,read,{pattern:SIGN_IN_ID,additions:3,guardChanges:4});
}

// Two-step sign-in from My Settings and the admin reset (ERP 3.43.0) are a
// reviewed, non-tool auth exclusion chained after the sign-in review: six
// signed-in account routes, no guard changes. Undoing exactly those rows must
// restore the sign-in-era manifest bytes.
const ACCOUNT_TWO_FACTOR_ID=/^(GET \/api\/auth\/2fa\/status|POST \/api\/auth\/2fa\/(setup\/start|setup\/confirm|recovery-codes)|DELETE \/api\/auth\/2fa|DELETE \/api\/admin\/users\/:userId\/two-factor)#1$/;

export function verifyAccountTwoFactorDelta(review,earlier,read){
  return verifyReviewedRouteDelta(review,earlier,read,{pattern:ACCOUNT_TWO_FACTOR_ID,additions:6,guardChanges:0});
}

// The workstation credential check is never a connector action: no tool exposes passwords or approval.
export function verifyPrintSettingsAuthorizationDelta(review,earlier,read){
  return verifyReviewedRouteDelta(review,earlier,read,{pattern:/^POST \/api\/factory\/print-settings-authorize#1$/,additions:1,guardChanges:0});
}

function sortedRoles(roles){
  return Object.fromEntries(Object.entries(roles).map(([scope,rule])=>[scope,{...rule,allow:rule.allow?.toSorted(),deny:rule.deny?.toSorted()}]));
}

// Route rules moved in front of their handlers (security release) are a reviewed
// tightening: no route is added, removed or opened, and none is a connector
// business candidate. Each changed row may only gain one guard after requireAuth
// and a role rule where there was none, or list the same roles in another order. Undoing them must restore the bytes of
// the newest earlier review.
export function verifyRouteGuardTightening(review,earlier,read){
  let tightened=0;
  const undone=undoRuleChanges(review,earlier,read,38,({id,previous,current})=>{
    if(previous.roles==="any"){
      assert.ok(Object.values(current.roles).some(rule=>rule.allow?.length>0||rule.deny?.length>0),id);
      assert.equal(current.guards.replace(/^requireAuth > (<anonymous>|requireNonPOS) > /,"requireAuth > "),previous.guards,id);
      tightened++;
    }else{
      assert.equal(current.guards,previous.guards,id);
      assert.deepEqual(sortedRoles(current.roles),sortedRoles(previous.roles),id);
    }
  });
  assert.equal(tightened,36);
  return ruleChangeEvidence(review,undone,tightened,read);
}

// Shop till users are refused on stored files and the supplier profit check: a
// reviewed tightening chained after the one above. Each of the twelve rows only
// gains requireNonPOS after requireAuth and the matching POS denial.
const SHOP_TILL_ID=/^(GET \/api\/(files|files\/:id\/(download|preview)|file-folders)|(GET|POST|PUT) \/api\/supplier-profit-check\/(location-groups|otw-containers|proforma\/:proformaId\/export-supplier|export-internal|po-overrides|po-overrides\/bulk|import-by-codes))#1$/;

export function verifyShopTillRefusals(review,earlier,read){
  const undone=undoRuleChanges(review,earlier,read,12,({id,previous,current})=>{
    assert.match(id,SHOP_TILL_ID);
    assert.equal(current.guards,previous.guards.replace(/^requireAuth > /,"requireAuth > requireNonPOS > "),id);
    const before=previous.roles==="any"?{}:previous.roles;
    assert.equal(before.session?.deny,undefined,id);
    assert.deepEqual(current.roles,{...before,session:{...before.session,deny:["POS"]}},id);
  });
  return ruleChangeEvidence(review,undone,review.changes.length,read);
}

// Routes that show or post across companies say so: a reviewed record chained
// after the one above. Each row only gains its crossCompany value; guards, roles,
// permission and the active company stay as they were.
const COMPANY_REACH={"authorized-companies":32,"company-family":18};

export function verifyCompanyReach(review,earlier,read){
  const counts={};
  const undone=undoRuleChanges(review,earlier,read,50,({id,previous,current})=>{
    assert.equal(previous.crossCompany,undefined,id);
    assert.equal(current.crossCompany?.length,1,id);
    assert.deepEqual([current.guards,current.roles],[previous.guards,previous.roles],id);
    const [reach]=current.crossCompany;
    counts[reach]=(counts[reach]??0)+1;
  },({crossCompany:_reach,...row})=>row);
  assert.deepEqual(counts,COMPANY_REACH);
  // No guard changed, so no guard replacement is added.
  return ruleChangeEvidence(review,undone,0,read);
}

// Opening a file sent in staff chat is a reviewed, non-tool exclusion chained
// after the company reach review: one signed-in route in the access manifest and
// no other change. Removing exactly that row must restore the company-reach bytes.
const CHAT_ATTACHMENT_ID="GET /api/chat/attachments/:id#1";

export function verifyChatAttachmentDelta(review,companyReach,read){
  assert.equal(review.enabled,false);
  assert.equal(review.base,companyReach.base);
  assert.deepEqual(review.ids,[CHAT_ATTACHMENT_ID]);
  assert.deepEqual(review.sources.map(entry=>entry.path),[ACCESS_MANIFEST]);
  const text=read(ACCESS_MANIFEST);
  assert.equal(blob(text),review.sources[0].blobSha);
  const prior=undoRouteDelta(text,true,{additions:review.ids,guardChanges:[]});
  assert.equal(blob(prior),sourceBlob(companyReach,ACCESS_MANIFEST));
  return {
    read:file=>file===ACCESS_MANIFEST?prior:read(file),
    apply(lock,reconciliation){
      for(const evidence of [lock,reconciliation])evidence.sources.find(entry=>entry.path===ACCESS_MANIFEST).blobSha=review.sources[0].blobSha;
      reconciliation.accessRegistrations+=1;
      reconciliation.reviewedAdditions+=1;
    },
  };
}

// The route for POS PDFs kept in one server's memory is gone (nothing stored a
// file there): a reviewed removal chained after the reviews above. Putting back
// exactly that row must restore the bytes of the newest earlier review of each manifest.
const POS_TEMP_PDF_ID="GET /api/pos/temp-pdf/:id#1";

export function verifyPosTempPdfRemoval(review,earlier,read){
  assert.equal(review.enabled,false);
  assert.ok(earlier.length>0&&earlier.every(older=>older.base===review.base),"Reviewed deltas use different ERP bases");
  assert.deepEqual(review.removals.map(({id,row})=>[id,row.id]),[[POS_TEMP_PDF_ID,POS_TEMP_PDF_ID]]);
  const prior=new Map();
  for(const [file,access] of MANIFESTS){
    const text=read(file);
    assert.equal(blob(text),sourceBlob(review,file));
    const restored=restoreRemovedRoute(text,access,review.removals[0]);
    const previous=earlier.find(older=>older.sources.some(entry=>entry.path===file));
    assert.ok(previous,"No earlier review covers "+file);
    assert.equal(blob(restored),sourceBlob(previous,file));
    prior.set(file,restored);
  }
  return {
    read:file=>prior.has(file)?prior.get(file):read(file),
    apply(lock,reconciliation){
      for(const [file] of MANIFESTS)for(const evidence of [lock,reconciliation])evidence.sources.find(entry=>entry.path===file).blobSha=sourceBlob(review,file);
      reconciliation.baselineRegistrations-=1;
      reconciliation.accessRegistrations-=1;
    },
  };
}

function restoreRemovedRoute(text,access,{id,before,row}){
  const key=value=>access?value:value.slice(0,-2);
  const lines=text.split("\n");
  assert.ok(lines.every(line=>manifestRowKey(line.trim(),access)!==key(id)),"Removed route is still registered: "+id);
  const places=lines.flatMap((line,index)=>manifestRowKey(line.trim(),access)===key(before)?[index]:[]);
  assert.equal(places.length,1,"Reviewed position not found once: "+before);
  const entry=access?JSON.stringify(row):JSON.stringify(key(id)+" ["+row.guards+"]");
  lines.splice(places[0],0,"    "+entry+",");
  const count=JSON.parse(text).routeCount;
  return lines.join("\n").replace('"routeCount": '+count+',','"routeCount": '+(count+1)+',');
}

// Bale label artwork comes from the pinned Factory company: a reviewed change
// chained after the removal above. The one row only changes its companyScope.
const LABEL_ARTWORK_ID="GET /labels/hmd-:slug.jpg#1";

export function verifyLabelArtworkCompany(review,earlier,read){
  const undone=undoRuleChanges(review,earlier,read,1,({id,previous,current})=>{
    assert.equal(id,LABEL_ARTWORK_ID);
    assert.deepEqual([previous.companyScope,current.companyScope],["active-company","pinned-company"]);
    assert.deepEqual([current.guards,current.roles],[previous.guards,previous.roles]);
  },row=>({...row,companyScope:"active-company"}));
  // No guard changed, so no guard replacement is added.
  return ruleChangeEvidence(review,undone,0,read);
}

// Checks every reviewed row change and undoes them; the result must be the bytes of the newest earlier review.
function undoRuleChanges(review,earlier,read,count,inspect,comparable=row=>row){
  assert.equal(review.enabled,false);
  assert.ok(earlier.length>0&&earlier.every(older=>older.base===review.base),"Reviewed deltas use different ERP bases");
  assert.equal(review.changes.length,count);
  assert.equal(new Set(review.changes.map(change=>change.id)).size,count);
  assert.deepEqual(review.sources.map(entry=>entry.path),[ACCESS_MANIFEST]);
  const text=read(ACCESS_MANIFEST);
  assert.equal(blob(text),review.sources[0].blobSha);
  let prior=text;
  for(const change of review.changes){
    const {id,previous,current}=change;
    assert.equal(current.id,id);
    inspect(change);
    assert.deepEqual(comparable({...current,guards:previous.guards,roles:previous.roles}),previous,id);
    const row=JSON.stringify(current);
    assert.equal(prior.split(row).length,2,"Reviewed rule change not found once: "+id);
    prior=prior.replace(row,()=>JSON.stringify(previous));
  }
  const before=earlier.find(older=>older.sources.some(entry=>entry.path===ACCESS_MANIFEST));
  assert.ok(before,"No earlier review covers "+ACCESS_MANIFEST);
  assert.equal(blob(prior),sourceBlob(before,ACCESS_MANIFEST));
  return prior;
}

function ruleChangeEvidence(review,prior,replacements,read){
  return {
    read:file=>file===ACCESS_MANIFEST?prior:read(file),
    apply(lock,reconciliation){
      for(const evidence of [lock,reconciliation])evidence.sources.find(entry=>entry.path===ACCESS_MANIFEST).blobSha=review.sources[0].blobSha;
      reconciliation.reviewedGuardReplacements+=replacements;
    },
  };
}

function verifyReviewedRouteDelta(review,earlier,read,scope){
  assert.equal(review.enabled,false);
  assert.ok(earlier.length>0&&earlier.every(older=>older.base===review.base),"Reviewed deltas use different ERP bases");
  const ids=[...review.additions,...review.guardChanges.map(change=>change.id)];
  assert.equal(review.additions.length,scope.additions);
  assert.equal(review.guardChanges.length,scope.guardChanges);
  assert.equal(new Set(ids).size,ids.length);
  for(const id of ids)assert.match(id,scope.pattern);
  const prior=new Map();
  for(const [file,access] of MANIFESTS){
    const text=read(file);
    assert.equal(blob(text),sourceBlob(review,file));
    const restored=undoRouteDelta(text,access,review);
    const previous=earlier.find(older=>older.sources.some(entry=>entry.path===file));
    assert.ok(previous,"No earlier review covers "+file);
    assert.equal(blob(restored),sourceBlob(previous,file));
    prior.set(file,restored);
  }
  return {
    read:file=>prior.has(file)?prior.get(file):read(file),
    apply(lock,reconciliation){
      for(const [file] of MANIFESTS)for(const evidence of [lock,reconciliation])evidence.sources.find(entry=>entry.path===file).blobSha=sourceBlob(review,file);
      reconciliation.baselineRegistrations+=review.additions.length;
      reconciliation.accessRegistrations+=review.additions.length;
    },
  };
}

export { reconcileRoutes, checkConnectorContract };

function blob(text) {
  return createHash("sha1").update("blob " + Buffer.byteLength(text) + "\0").update(text).digest("hex");
}

// Bind the additive, non-tool attendance review to both the historical audit
// and the exact current files. Removing those entries must restore every byte.
export function verifyAttendanceDelta(lock, reconciliation, review, read) {
  assert.equal(review.base, lock.erpCommit);
  assert.equal(review.enabled, false);
  assert.equal(review.ids.length, 12);
  assert.equal(new Set(review.ids).size, 12);
  for(const id of review.ids) assert.match(id,/^(GET|POST) \/(iclock\/(cdata|getrequest|ping)(\.aspx)?|api\/factory\/settings\/(attendance-devices|machine-attendance))#1$/);
  for(const kind of ["baseline","access"]){
    const access=kind==="access";
    const file=access?"config/route-access-manifest.json":"config/route-manifest.json";
    const text=read(file);
    const source=review.sources.find(entry=>entry.path===file);
    assert.equal(blob(text),source.blobSha);
    const ids=review.ids.map(id=>access?id:id.slice(0,-2));
    const removed=[];
    const lines=text.split("\n").filter(line=>{
      const value=line.trim();
      if(!value.endsWith(",") || !(access?value.startsWith('{"id":'):value.startsWith('"GET ')||value.startsWith('"POST ')))return true;
      const row=JSON.parse(value.slice(0,-1));
      const key=access?row.id:row.split(" [")[0];
      if(!ids.includes(key))return true;
      removed.push(key);
      return false;
    });
    assert.deepEqual(removed,ids);
    const count=access?"accessRegistrations":"baselineRegistrations";
    const original=lines.join("\n").replace('"routeCount": '+(reconciliation[count]+ids.length)+',','"routeCount": '+reconciliation[count]+',');
    for(const evidence of [lock,reconciliation]){
      const record=evidence.sources.find(entry=>entry.path===file);
      assert.equal(blob(original),record.blobSha);
      record.blobSha=source.blobSha;
    }
    reconciliation[count]+=ids.length;
  }
}

// Factory Intelligence is a reviewed, non-tool exclusion: optional read-only
// analysis pages. Removing exactly its routes must restore the attendance-era
// access manifest, and only two page-registration sources may move, each to the
// exact reviewed bytes. Any other change still needs new connector evidence.
const INTELLIGENCE_ID=/^(GET|POST|PUT|DELETE) \/api\/factory\/intelligence-suite\/[a-z:/-]+#1$/;
const INTELLIGENCE_SOURCES=["client/src/components/FactoryPartiesAndAdminRoutes.tsx","shared/factoryAccessRegistry.ts"];
const ACCESS_MANIFEST="config/route-access-manifest.json";

export function verifyFactoryIntelligenceDelta(review,attendance,read) {
  assert.equal(review.enabled,false);
  assert.equal(review.base,attendance.base);
  assert.equal(review.ids.length,18);
  assert.equal(new Set(review.ids).size,18);
  for(const id of review.ids)assert.match(id,INTELLIGENCE_ID);
  assert.deepEqual(review.sources.map(entry=>entry.path),[ACCESS_MANIFEST]);
  assert.deepEqual(review.sourceChanges.map(entry=>entry.path),INTELLIGENCE_SOURCES);
  const text=read(ACCESS_MANIFEST);
  assert.equal(blob(text),review.sources[0].blobSha);
  const removed=[];
  const kept=text.split("\n").filter(line=>{
    const value=line.trim();
    if(!value.startsWith('{"id":')||!value.endsWith(","))return true;
    const {id}=JSON.parse(value.slice(0,-1));
    if(!review.ids.includes(id))return true;
    removed.push(id);
    return false;
  });
  assert.deepEqual(removed,review.ids);
  const count=JSON.parse(text).routeCount;
  const prior=kept.join("\n").replace('"routeCount": '+count+',','"routeCount": '+(count-removed.length)+',');
  assert.equal(blob(prior),attendance.sources.find(entry=>entry.path===ACCESS_MANIFEST).blobSha);
  return {
    read:file=>file===ACCESS_MANIFEST?prior:read(file),
    apply({lock,reconciliation,evidence}){
      for(const list of [lock.sources,reconciliation.sources])list.find(entry=>entry.path===ACCESS_MANIFEST).blobSha=review.sources[0].blobSha;
      reconciliation.accessRegistrations+=removed.length;
      reconciliation.reviewedAdditions+=removed.length;
      applySourceChanges(review.sourceChanges,evidence);
    },
  };
}

// Private, default-disabled read-only diagnostic, never a connector tool.
const RETURN_REPLAY_PREVIEW_ID="GET /api/intercompany-container-trading/linked-trades/:tradeId/partial-return-replay-preview#1";

export function verifyPartialReturnReplayPreviewDelta(review,earlier,read){
  assert.equal(review.enabled,false);
  assert.equal(review.base,earlier.base);
  assert.deepEqual(review.ids,[RETURN_REPLAY_PREVIEW_ID]);
  assert.deepEqual(review.sources.map(entry=>entry.path),[ACCESS_MANIFEST]);
  const text=read(ACCESS_MANIFEST);
  assert.equal(blob(text),review.sources[0].blobSha);
  assert.deepEqual(JSON.parse(text).routes.filter(row=>row.id===RETURN_REPLAY_PREVIEW_ID),[{
    id:RETURN_REPLAY_PREVIEW_ID,
    guards:"requireAuth > <anonymous> > <anonymous> > validateRequest > handlePreview",
    auth:"session",companyScope:"active-company",roles:{session:{allow:["Developer","Owner"]}},permission:"none"
  }]);
  const prior=undoRouteDelta(text,true,{additions:review.ids,guardChanges:[]});
  assert.equal(blob(prior),sourceBlob(earlier,ACCESS_MANIFEST));
  return {
    read:file=>file===ACCESS_MANIFEST?prior:read(file),
    apply(lock,reconciliation){
      for(const evidence of [lock,reconciliation])evidence.sources.find(entry=>entry.path===ACCESS_MANIFEST).blobSha=review.sources[0].blobSha;
      reconciliation.accessRegistrations+=1;
      reconciliation.reviewedAdditions+=1;
    },
  };
}

// Private, default-disabled mutation, not a connector tool or exposed action.
const RETURN_REPLAY_APPLY_ID="POST /api/intercompany-container-trading/linked-trades/:tradeId/partial-return-replay-apply#1";
export function verifyPartialReturnReplayApplyDelta(review,earlier,read){
  assert.equal(review.enabled,false);
  assert.equal(review.base,earlier.base);
  assert.deepEqual(review.ids,[RETURN_REPLAY_APPLY_ID]);
  assert.deepEqual(review.sources.map(entry=>entry.path),[ACCESS_MANIFEST]);
  const text=read(ACCESS_MANIFEST);
  assert.equal(blob(text),review.sources[0].blobSha);
  assert.deepEqual(JSON.parse(text).routes.filter(row=>row.id===RETURN_REPLAY_APPLY_ID),[{
    id:RETURN_REPLAY_APPLY_ID,
    guards:"requireAuth > <anonymous> > <anonymous> > <anonymous> > <anonymous> > <anonymous> > <anonymous> > <anonymous> > validateRequest > handleApply",
    auth:"session",companyScope:"active-company",roles:{session:{allow:["Developer","Owner"]}},
    permission:["mod_accounting","act_create_voucher","act_adjust_stock","fld_cost_price"]
  }]);
  const prior=undoRouteDelta(text,true,{additions:review.ids,guardChanges:[]});
  assert.equal(blob(prior),sourceBlob(earlier,ACCESS_MANIFEST));
  return {
    read:file=>file===ACCESS_MANIFEST?prior:read(file),
    apply(lock,reconciliation){
      for(const evidence of [lock,reconciliation])evidence.sources.find(entry=>entry.path===ACCESS_MANIFEST).blobSha=review.sources[0].blobSha;
      reconciliation.accessRegistrations+=1;
      reconciliation.reviewedAdditions+=1;
    }
  };
}

// Exact self-only identity check, never a connector tool or role mutation.
const JNAH_SELF_ROLE_READ_ID="GET /api/auth/me/jnah-correction-memberships#1";
export function verifyJnahSelfRoleReadDelta(review,earlier,read){
  assert.equal(review.enabled,false);
  assert.equal(review.base,"e0c712077443f5f70c45c0f2657d236311d5b734");
  assert.deepEqual(review.ids,[JNAH_SELF_ROLE_READ_ID]);
  assert.deepEqual(review.sources.map(entry=>entry.path),[ACCESS_MANIFEST]);
  const text=read(ACCESS_MANIFEST);
  assert.equal(blob(text),review.sources[0].blobSha);
  assert.deepEqual(JSON.parse(text).routes.filter(row=>row.id===JNAH_SELF_ROLE_READ_ID),[{
    id:JNAH_SELF_ROLE_READ_ID,
    guards:"requireAuth > <anonymous> > validateRequest > readOwnCorrectionMemberships",
    auth:"session",companyScope:"context-optional",roles:{session:{allow:["Developer"]}},permission:"none"
  }]);
  const prior=undoRouteDelta(text,true,{additions:review.ids,guardChanges:[]});
  assert.equal(blob(prior),sourceBlob(earlier,ACCESS_MANIFEST));
  return {
    read:file=>file===ACCESS_MANIFEST?prior:read(file),
    apply(lock,reconciliation){
      for(const evidence of [lock,reconciliation])evidence.sources.find(entry=>entry.path===ACCESS_MANIFEST).blobSha=review.sources[0].blobSha;
      reconciliation.accessRegistrations+=1;
      reconciliation.reviewedAdditions+=1;
    }
  };
}

// The transfer shortage question, the draft-charge revision route, the developer
// offline switch and an earlier request limit: one reviewed record, never a tool.
// No row may change anything but its guard chain, and only in the ways below.
const TRANSFER_CONFIRMATION_ADDITIONS=["GET /api/auth/system-availability#1","POST /api/admin/system-availability#1","POST /api/stock-transfers/:transferId/draft-revisions#1"];
const AVAILABILITY_MOUNT="USE / [systemAvailabilityBoundary]";
const REVIEWED_GUARD_STEPS=[[/^(?:PUT|PATCH|POST) \/api\/(?:stock-transfers|stock-transfer-orders|vouchers\/:id\/(?:transfer|finalize))/,guards=>guards.replace("transferConfirmation > ","").replace("authorizeDraftEdit > ","")],[/^GET \/api\/.*\/stock-items\/:stockItemId\/vouchers\/:year\/:month#1$/,guards=>guards.replace(/^<anonymous> > /,"").replace(/reply(?:Offline)?MonthVouchers$/,"<anonymous>")]];

export function verifyTransferConfirmationDelta(review,earlier,read){
  assert.equal(review.enabled,false);
  assert.deepEqual(review.additions,TRANSFER_CONFIRMATION_ADDITIONS);
  assert.deepEqual(review.baselineAdditions,TRANSFER_CONFIRMATION_ADDITIONS.slice(0,2));
  assert.deepEqual(review.mountAdditions,[AVAILABILITY_MOUNT]);
  assert.deepEqual(review.sourceChanges.map(entry=>entry.path),["client/src/App.tsx"]);
  assert.equal(review.guardChanges.length,8);
  for(const {id,previous,current} of review.guardChanges){
    const step=REVIEWED_GUARD_STEPS.find(([pattern])=>pattern.test(id));
    assert.ok(step,id);
    assert.notEqual(current,previous,id);
    assert.equal(step[1](current),previous,id);
  }
  const prior=new Map();
  for(const [file,access] of MANIFESTS){
    const text=read(file);
    assert.equal(blob(text),sourceBlob(review,file));
    const restored=access?undoRouteDelta(text,true,review):undoAvailabilityMount(undoRouteDelta(text,false,{additions:review.baselineAdditions,guardChanges:[]}));
    const previous=earlier.find(older=>older.sources.some(entry=>entry.path===file));
    assert.ok(previous,"No earlier review covers "+file);
    assert.equal(blob(restored),sourceBlob(previous,file));
    prior.set(file,restored);
  }
  return {
    read:file=>prior.has(file)?prior.get(file):read(file),
    apply(lock,reconciliation,pageSources){
      for(const [file] of MANIFESTS)for(const evidence of [lock,reconciliation])evidence.sources.find(entry=>entry.path===file).blobSha=sourceBlob(review,file);
      reconciliation.baselineRegistrations+=review.baselineAdditions.length;
      reconciliation.accessRegistrations+=review.additions.length;
      reconciliation.reviewedAdditions+=review.additions.length-review.baselineAdditions.length;
      reconciliation.reviewedGuardReplacements+=review.guardChanges.length;
      applySourceChanges(review.sourceChanges,pageSources);
    },
  };
}

function undoAvailabilityMount(text){
  const line="    "+JSON.stringify(AVAILABILITY_MOUNT)+",\n";
  assert.equal(text.split(line).length,2,"Reviewed mount not found once");
  const count=JSON.parse(text).middlewareMountCount;
  return text.replace(line,"").replace('"middlewareMountCount": '+count+',','"middlewareMountCount": '+(count-1)+',');
}

function applySourceChanges(changes,evidence){
  for(const change of changes){
    const records=evidence.flat().filter(entry=>entry.path===change.path);
    assert.ok(records.length>0,"Missing reviewed source: "+change.path);
    for(const record of records){
      assert.equal(record.blobSha,change.previousBlobSha);
      record.blobSha=change.blobSha;
    }
  }
}

// Split voucher plans are interactive financial schedules, not connector tools.
export function verifySplitVoucherDelta(review, earlier, read) {
  assert.deepEqual(review.additions, [
    "GET /api/split-voucher-plans#1",
    "POST /api/split-voucher-plans#1",
    "POST /api/split-voucher-plans/cancel#1",
  ]);
  return verifyReviewedRouteDelta(review, earlier, read, {
    additions: 3,
    guardChanges: 0,
    pattern: /^(GET|POST) \/api\/split-voucher-plans(\/cancel)?#1$/,
  });
}
