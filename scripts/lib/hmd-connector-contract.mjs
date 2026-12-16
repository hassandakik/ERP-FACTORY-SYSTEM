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

export { reconcileRoutes, checkConnectorContract };
