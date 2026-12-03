export function retailSackSourceKey(factoryCompanyId,baleId){
  if(![factoryCompanyId,baleId].every(n=>Number.isSafeInteger(n)&&n>0))throw new Error("Invalid Factory sack identity");
  return `retail-sack-source:${factoryCompanyId}:${baleId}`;
}

export function retailSackPairKey(factoryCompanyId,customerId){
  if(![factoryCompanyId,customerId].every(n=>Number.isSafeInteger(n)&&n>0))throw new Error("Invalid Factory customer identity");
  return `retail-sack-pair:${factoryCompanyId}:${customerId}`;
}

export function assertSackSourceReplay(previous,requested){
  const fields=["factoryCompanyId","retailCompanyId","customerId","supplierId","receivingLocationId","orderId","dispatchId","financialId","revision","baleId","baleReference","sourceScanId","sourceFingerprint","goodsCost"];
  if(fields.some(key=>previous[key]!==requested[key]))throw new Error("Factory bale already linked to different receipt evidence");
}
