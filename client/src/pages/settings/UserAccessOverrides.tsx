import { Shield, RotateCcw } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { matrixActions, matrixResources, canStageRoleDecision, ruleKey } from "./rolePermissionMatrixModel";
import type { AccessControlAction, AccessControlResource, AccessDecision } from "@shared/accessControlV2";
import { UserAccessOverridesSection1, formatAction } from "./UserAccessOverridesSection1";
import { useUserAccessOverridesPart1 } from "./useUserAccessOverridesPart1";
import { useUserAccessOverridesPart2 } from "./useUserAccessOverridesPart2";
import { useUserAccessOverridesPart3, type EffectiveSource } from "./useUserAccessOverridesPart3";
import { useUserAccessOverridesPart4, MAX_BATCH } from "./useUserAccessOverridesPart4";
import { UserAccessOverridesSection2 } from "./UserAccessOverridesSection2";

const EFFECTIVE_SOURCE_LABEL: Record<EffectiveSource, string> = {
  not_member: "not a company member",
  system_role: "system role",
  hard_restriction: "system restriction",
  legacy: "current role permissions",
  v2_active: "active V2 rules",
};

export function UserAccessOverrides() {
  const step1Result = useUserAccessOverridesPart1();
  const {
    selectedCompany,
    companyId,
    client,
    userId,
    setUserId,
    module,
    setModule,
    filter,
    setFilter,
    draft,
    setDraft,
    reason,
    setReason,
    confirm,
    setConfirm,
    message,
    setMessage,
    previewResource,
    setPreviewResource,
    previewAction,
    setPreviewAction,
    members,
  } = step1Result;
  const step2Result = useUserAccessOverridesPart2({ companyId, userId, members, previewResource, previewAction });
  const { user, preview } = step2Result;
  const step3Result = useUserAccessOverridesPart3({
    companyId,
    userId,
    previewResource,
    previewAction,
    setDraft,
    setReason,
    setConfirm,
    setUserId,
    setMessage,
    user,
  });
  const { effective, effectiveDecision, saved } = step3Result;
  const step4Result = useUserAccessOverridesPart4({
    members,
    userId,
    companyId,
    draft,
    module,
    filter,
    reason,
    setConfirm,
    setMessage,
    client,
    user,
    saved,
  });
  const { currentMember, locked, changes, rows, canSave, batch } = step4Result;

  const setDecision = (resource: AccessControlResource, action: AccessControlAction, decision: AccessDecision) => {
    if (locked || !canStageRoleDecision(currentMember?.role ?? "", resource, action, decision)) return;
    setDraft((previous) => new Map(previous).set(ruleKey(resource, action), decision));
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Shield className="h-5 w-5" /> User Access — Shadow Overrides
        </CardTitle>
        <CardDescription>
          Choose an existing company member to stage individual exceptions. Role assignment remains in the existing
          Company Roles editor; no new role is activated here.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {message && (
          <p role="status" className="rounded-md border p-3 text-sm">
            {message}
          </p>
        )}
        {members.isError && (
          <p role="alert" className="text-sm text-destructive">
            Company members unavailable: {members.error.message}
          </p>
        )}
        <UserAccessOverridesSection1
          userId={userId}
          setUserId={setUserId}
          members={members}
          companyId={companyId}
          module={module}
          setModule={setModule}
          filter={filter}
          setFilter={setFilter}
        />
        {user.isError && (
          <p role="alert" className="text-sm text-destructive">
            Policy unavailable: {user.error.message}
          </p>
        )}
        {user.data && user.data.companyId === companyId && (
          <>
            <p className="text-sm">
              Current company role: <strong>{user.data.role}</strong> · policy revision {user.data.policy.revision} ·{" "}
              {changes.length} unsaved exceptions
            </p>
            {locked && (
              <p className="text-sm text-amber-700 dark:text-amber-300">
                This user's role is protected or the company policy is not editable in shadow mode.
              </p>
            )}
            <UserAccessOverridesSection2
              rows={rows}
              draft={draft}
              saved={saved}
              locked={locked}
              batch={batch}
              setDecision={setDecision}
              currentMember={currentMember}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={locked || batch.isPending}
                onClick={() => {
                  const next = new Map(draft);
                  rows.forEach((resource) =>
                    matrixActions.forEach((action) => next.set(ruleKey(resource, action), "inherit"))
                  );
                  setDraft(next);
                }}
              >
                <RotateCcw className="mr-1 h-4 w-4" /> Reset visible to role
              </Button>
              <Button size="sm" variant="outline" onClick={() => setDraft(new Map(saved))} disabled={batch.isPending}>
                Discard draft
              </Button>
            </div>
            <label className="block space-y-1 text-sm font-medium">
              Reason for change
              <Input
                aria-label="Override change reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                placeholder="Why should this user's access change?"
              />
            </label>
            {changes.length > MAX_BATCH && (
              <p role="alert" className="text-sm text-destructive">
                Only 100 overrides can be saved per batch.
              </p>
            )}
            <Button disabled={!canSave || batch.isPending} onClick={() => setConfirm(true)}>
              Review {changes.length} overrides
            </Button>
            <div className="rounded-md border p-3 space-y-2 text-sm">
              <h3 className="font-semibold">View as user — diagnostic preview</h3>
              <div className="flex flex-wrap gap-2">
                <Select
                  value={previewResource}
                  onValueChange={(value) => setPreviewResource(value as AccessControlResource)}
                >
                  <SelectTrigger className="w-[210px]" aria-label="Preview resource">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {matrixResources.map((resource) => (
                      <SelectItem key={resource} value={resource}>
                        {resource}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={previewAction} onValueChange={(value) => setPreviewAction(value as AccessControlAction)}>
                  <SelectTrigger className="w-[160px]" aria-label="Preview action">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {matrixActions.map((action) => (
                      <SelectItem key={action} value={action}>
                        {formatAction(action)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {preview.data && preview.data.companyId === companyId ? (
                <p>
                  Role rule: {preview.data.roleDecision} · user exception: {preview.data.userDecision} · proposed result
                  if handler verified:{" "}
                  <strong>{preview.data.hypotheticalIfHandlerVerified.allowed ? "Allow" : "Deny"}</strong> (
                  {preview.data.hypotheticalIfHandlerVerified.reason})
                </p>
              ) : (
                <p className="text-muted-foreground">Preview not available.</p>
              )}
              {effectiveDecision ? (
                <p data-testid="user-access-effective-now">
                  Effective now: <strong>{effectiveDecision.allowed ? "Allow" : "Deny"}</strong> (
                  {EFFECTIVE_SOURCE_LABEL[effectiveDecision.source]})
                  {effective.data?.enforced ? null : (
                    <span className="block text-xs text-muted-foreground">
                      V2 rules are not enforced for this company.
                    </span>
                  )}
                </p>
              ) : null}
              <p className="text-muted-foreground text-xs">
                Server-side hypothetical only; no impersonation. Does not account for all legacy page, location, field,
                or hard-denial policies and never grants live access.
              </p>
            </div>
          </>
        )}
        <Dialog open={confirm} onOpenChange={setConfirm}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Review user-specific overrides</DialogTitle>
              <DialogDescription>
                Company: {selectedCompany?.name} · User: {userId}. Proposed shadow changes only.
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-56 overflow-y-auto text-sm">
              {changes.map((change) => (
                <p key={ruleKey(change.resource, change.action)}>
                  {change.resource} / {change.action}: {saved.get(ruleKey(change.resource, change.action)) ?? "inherit"}{" "}
                  → <strong>{change.decision}</strong>
                </p>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Reason: {reason}</p>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirm(false)}>
                Cancel
              </Button>
              <Button
                disabled={!canSave || batch.isPending}
                onClick={() =>
                  user.data &&
                  batch.mutate({
                    changes,
                    reason: reason.trim(),
                    expectedRevision: user.data.policy.revision,
                  })
                }
              >
                {batch.isPending ? "Saving…" : "Save shadow overrides"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
