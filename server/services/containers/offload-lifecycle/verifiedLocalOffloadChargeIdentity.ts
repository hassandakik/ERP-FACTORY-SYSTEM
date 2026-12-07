/** Exact, company-local identity for verified Factory receiving charges. */
export function verifiedLocalOffloadChargeIdentity(companyId:number, containerId:number, containerNumber:string) {
  if (!/^FD-[1-9]\d*-[1-9]\d*-[1-9]\d*$/.test(containerNumber) ||
      !Number.isSafeInteger(companyId) || companyId <= 0 ||
      !Number.isSafeInteger(containerId) || containerId <= 0) {
    throw new Error("Invalid verified local offload identity");
  }
  return {
    prefix: companyId+":"+containerId+":",
    numbers:["DUTY","OFFICE","TRANS","XFER"].map(p=>p+"-"+containerNumber+"-"+containerId),
    additionalPattern:"^CHG-"+containerNumber+"-"+containerId+"-[0-9]+$",
  };
}

/** The posting marker, not a mutable description or voucher number, owns the charge. */
export function reconcileVerifiedLocalOffloadChargeIds(
  prefix:string, rows:readonly {id:number;sourceId:string}[], exactFamilyIds:readonly number[]
):number[] {
  const known=new Set<number>();
  const phases=new Set<string>();
  for (const row of rows) {
    const phase=row.sourceId.slice(prefix.length);
    if (!row.sourceId.startsWith(prefix) || !Number.isSafeInteger(row.id) || row.id<=0 ||
        !/^(duties|office|transport|transfer|(?:0|[1-9]\d*):additional)$/.test(phase) ||
        known.has(row.id) || phases.has(phase)) {
      throw new Error("Ambiguous local offload charge posting identity");
    }
    known.add(row.id);
    phases.add(phase);
  }
  if (exactFamilyIds.some(id=>!known.has(id))) {
    throw new Error("Local offload charge is missing its durable posting identity");
  }
  return [...known].sort((a,b)=>a-b);
}
