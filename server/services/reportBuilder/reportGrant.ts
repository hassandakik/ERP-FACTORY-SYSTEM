import {and,eq} from "drizzle-orm";
import {db} from "../../db";
import {companies,users,userCompanyRoles,userLocations} from "@shared/schema";
import {REPORT_SOURCE_IDS,REPORT_ACCOUNT_KINDS} from "@shared/reportBuilder/dataSources";
import {getDatabaseScopeRuntimeContext} from "../security/databaseScopeRuntimeContext";
import {getCompanyRequestRuntimeContext} from "../security/companyRequestRuntimeContext";
import {pilotActorEnabled,pilotMembershipAllowed} from "./pilotPolicy";
import {TemplateError} from "./templateAccess";
import type {DeliveryGrant} from "./deliveryAccess";
import type {AccountPickerGrant} from "./accountPickerAccess";
import type {ScheduleGrant} from "./scheduleService";
import type {ManualInputGrant} from "./manualInputService";
export type ReportApiGrant=DeliveryGrant&AccountPickerGrant&ScheduleGrant&ManualInputGrant;
/** The source engine returns complete records, including sensitive fields.
 * Until a reviewed field/row permission mapping exists, only explicit,
 * unrestricted Developer memberships may use any source. No synthetic role.
 */
export async function checkPilotCompany(actorId:string,companyId:number):Promise<boolean>{
  const scope=getDatabaseScopeRuntimeContext();
  if(!pilotActorEnabled(actorId)||!scope||scope.kind!=="tenant"||
    !(companyId===scope.companyId||scope.scopeMode==="authorized-companies"&&scope.authorizedCompanyIds.includes(companyId)))return false;
  const [user]=await db.select({active:users.active,hiddenFields:users.hiddenErpCostFields}).from(users).where(eq(users.id,actorId)).limit(1);
  const [company]=await db.select({active:companies.active}).from(companies).where(eq(companies.id,companyId)).limit(1);
  const memberships=await db.select({role:userCompanyRoles.role,assignedLocationId:userCompanyRoles.assignedLocationId,cashAccountId:userCompanyRoles.cashAccountId,posStation:userCompanyRoles.posStation,posViewOnly:userCompanyRoles.posViewOnly}).from(userCompanyRoles).where(and(eq(userCompanyRoles.userId,actorId),eq(userCompanyRoles.companyId,companyId))).limit(2);
  const location=await db.select({id:userLocations.id}).from(userLocations).where(and(eq(userLocations.userId,actorId),eq(userLocations.companyId,companyId))).limit(1);
  return !!user&&!!company&&pilotMembershipAllowed({active:user.active,hiddenFields:user.hiddenFields,companyActive:company.active,memberships,hasLocationRestrictions:!!location.length});
}
export async function makeReportApiGrant(actorId:string,ownerId:number):Promise<ReportApiGrant>{
  const request=getCompanyRequestRuntimeContext();
  if(!request||request.userId!==actorId||request.companyId!==ownerId||request.role!=="Developer"||!await checkPilotCompany(actorId,ownerId))throw new TemplateError("FORBIDDEN","Report pilot unavailable");
  const owner=async(id:number)=>id===ownerId&&await checkPilotCompany(actorId,ownerId);
  const sourceCompany=async(id:number)=>await owner(ownerId)&&await checkPilotCompany(actorId,id);
  return {
    actorId,
    canManage:async(_action,id)=>owner(id),
    canUseArtifact:async(id)=>owner(id),
    canBindSource:async(id,binding)=>REPORT_SOURCE_IDS.includes(binding.source)&&await sourceCompany(id),
    canRead:async(source,id,selection)=>REPORT_SOURCE_IDS.includes(source)&&selection.source===source&&selection.companyIds.includes(id)&&await sourceCompany(id),
    canBrowseCompany:sourceCompany,
    canBrowseKind:async(id,kind)=>REPORT_ACCOUNT_KINDS.includes(kind)&&await sourceCompany(id),
    canReadAccount:async(account)=>REPORT_ACCOUNT_KINDS.includes(account.accountKind)&&await sourceCompany(account.companyId),
    canManageGroup:async(_action,id)=>owner(id),
    canWriteManualInput:async(id)=>owner(id),
    canGenerate:async(id,_template,mode)=>mode==="preview"&&await owner(id),
    canReadRun:async(id)=>owner(id),
    canDownloadRun:async(id)=>owner(id),
    canManageSchedule:async(_action,id)=>owner(id),
    canExecuteSchedule:async()=>false,
    canManageRecipient:async(_action,id)=>owner(id),
    canConfigureRecipients:async(id)=>owner(id),
    canDeliverReport:async()=>false,
    canRetryDelivery:async()=>false,
    // No validation bypass: publish, manual generation and automated delivery
    // remain unavailable until Phase 23 and reviewed audience/worker policies.
  };
}
