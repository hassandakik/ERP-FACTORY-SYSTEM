import {createHmac,timingSafeEqual} from "node:crypto";
import {TemplateError} from "./templateAccess";
export function accountCursor(secret:string,scope:unknown,after:number){
  const payload=Buffer.from(JSON.stringify({scope,after})).toString("base64url");
  return payload+"."+createHmac("sha256",secret).update(payload).digest("base64url");
}
export function readAccountCursor(secret:string,scope:unknown,cursor:string|null){
  if(!cursor)return 0;
  const [payload,signature,...rest]=cursor.split(".");
  const invalid=()=>{throw new TemplateError("INVALID_REQUEST","Invalid account cursor");};
  if(!payload||!signature||rest.length||cursor.length>2048)return invalid();
  const expected=createHmac("sha256",secret).update(payload).digest(),actual=Buffer.from(signature,"base64url");
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return invalid();
  try{
    const decoded=JSON.parse(Buffer.from(payload,"base64url").toString("utf8"));
    if(JSON.stringify(decoded.scope)!==JSON.stringify(scope)||!Number.isSafeInteger(decoded.after)||decoded.after<1)return invalid();
    return decoded.after as number;
  }catch{return invalid();}
}
