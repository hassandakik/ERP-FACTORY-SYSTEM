/**
 * Answers a request that has no active company, or no active role in it, with
 * the error's own status, code and message. Returns false for any other error.
 *
 *   if (replyToPermissionContextError(res, error)) return;
 */
import { ActiveCompanyPermissionContextError } from "../services/security/activeCompanyPermissionContext";
import { knownError, knownErrorReply } from "./knownErrorReply";

export const replyToPermissionContextError = knownErrorReply([knownError(ActiveCompanyPermissionContextError)]);
