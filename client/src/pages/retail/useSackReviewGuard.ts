import {useLayoutEffect,useMemo,useRef} from "react";
import {captureCompanyReadSnapshot} from "@/lib/companyCacheScope";

/** A confirmation can outlive its dialog, a refreshed financial review, or an
 * authenticated company switch. Only the still-visible review can submit it. */
export function useSackReviewGuard(companyId:number,enabled:boolean,identity:unknown){
  const token=useMemo(()=>({companyId,enabled,identity,scope:captureCompanyReadSnapshot()}),[companyId,enabled,identity]);
  const current=useRef<typeof token|null>(null);
  useLayoutEffect(()=>{
    current.current=token;
    return ()=>{current.current=null;};
  },[token]);
  return ()=>{
    const scope=captureCompanyReadSnapshot();
    return current.current===token&&enabled&&!scope.transitioning&&scope.companyId===companyId&&
      scope.revision===token.scope.revision;
  };
}
