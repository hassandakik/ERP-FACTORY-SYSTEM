/**
 * "Alter account" dialog of the Accounts Overview page.
 *
 * Split out of AccountsLegacy.tsx unchanged: the same read-only code field,
 * the same account-type and sub-type option lists, the same opening
 * balance/side pair, the same parent-group combobox (which excludes the
 * account itself and is hidden for Group accounts) and the same active toggle.
 */
import { useState } from "react";
import { ArrowLeftRight, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { AccountsLegacyModel } from "./useAccountsLegacyModel";
import { FactoryFxAgentWalletCard } from "../factory/factorynetposition/components/FactoryFxAgentWalletCard";
import { todayStr } from "../factory/factorynetposition/utils";
import { EditAccountOpeningBalanceFields } from "./EditAccountOpeningBalanceFields";
import { EditAccountParentGroupField } from "./EditAccountParentGroupField";
import { EditAccountDialogActions } from "./EditAccountDialogActions";
import { voidAsync } from "@/lib/voidAsync";
import type { UpdateLedgerAccount } from "@shared/schema";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

const ACCOUNT_TYPES = [
  "Asset",
  "Liability",
  "Equity",
  "Income",
  "Expense",
  "Bank",
  "Cash",
  "Indirect Expense",
  "Direct Expense",
  "Government Taxes",
  "Loans",
  "Duty Agent",
  "Transporter Agent",
  "Accounts Payable",
  "Profit",
];

const SUB_TYPE_OPTIONS: Record<string, string[]> = {
  Income: ["Direct Income", "Indirect Income"],
  Expense: ["Direct Expense", "Indirect Expense"],
  Liability: [
    "Current Liability",
    "Long-term Liability",
    "Loans Payable",
    "Output Tax",
    "Tax Payable",
    "sp_otw_clearing",
    "sp_cost_clearing",
    "sp_pay_deduction_clearing",
    "sp_payable",
  ],
  Asset: ["Current Asset", "Fixed Asset", "Input Tax", "Tax Receivable"],
};

const SUB_TYPE_PARENTS = ["Income", "Expense", "Liability", "Asset"];

type EditAccountValues = Omit<UpdateLedgerAccount, "id" | "companyId">;

// The directory may contain normalized display metadata or a legacy
// group assignment. A name edit must not resubmit any of that.
function changedAccountFields(
  data: EditAccountValues,
  dirtyFields: AccountsLegacyModel["editForm"]["formState"]["dirtyFields"]
): Partial<EditAccountValues> {
  const changed: Partial<EditAccountValues> = Object.fromEntries(
    Object.entries(data).filter(([key]) => dirtyFields[key as keyof EditAccountValues])
  );
  if ("openingBalance" in changed || "openingBalanceSide" in changed) {
    changed.openingBalance = data.openingBalance;
    changed.openingBalanceSide = data.openingBalanceSide;
  }
  return changed;
}

export function EditAccountDialog({ model }: { model: AccountsLegacyModel }) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(accountsCatalog);
  const { editForm, alterSelectedAccount, alterAccountType, updateLedgerMutation, deleteLedgerMutation } = model;
  const { dirtyFields } = editForm.formState;
  const [fxAccount, setFxAccount] = useState<{ id: number; name: string } | null>(null);

  return (
    <>
      <Dialog
        open={model.editDialogOpen}
        onOpenChange={(open) => {
          if (!open) model.closeEditAccountDialog();
        }}
      >
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-4 w-4 text-muted-foreground" />
              {mt("accounts.editAccountLabel")}
              {alterSelectedAccount && (
                <span className="text-muted-foreground font-normal text-sm truncate">
                  — {alterSelectedAccount.name}
                </span>
              )}
            </DialogTitle>
          </DialogHeader>
          {alterSelectedAccount && (
            <Form {...editForm}>
              <form
                onSubmit={voidAsync(
                  editForm.handleSubmit((data) => {
                    const changed = changedAccountFields(data, dirtyFields);
                    if (Object.keys(changed).length === 0) {
                      model.closeEditAccountDialog();
                      return;
                    }
                    updateLedgerMutation.mutate(
                      { id: alterSelectedAccount.accountId, ...changed },
                      { onSuccess: () => model.closeEditAccountDialog() }
                    );
                  })
                )}
                className="space-y-4 mt-1"
                noValidate
              >
                {/* Code — read only */}
                <ReadOnlyAccountCode code={alterSelectedAccount.code} />

                {/* Name */}
                <FormField
                  control={editForm.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{mt("accounts.accountName")}</FormLabel>
                      <FormControl>
                        <Input {...field} data-testid="input-alter-name" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Account Type */}
                <FormField
                  control={editForm.control}
                  name="accountType"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{mt("accounts.accountType")}</FormLabel>
                      <Select
                        onValueChange={(v) => {
                          field.onChange(v);
                          editForm.setValue("subType", "", { shouldDirty: true });
                        }}
                        value={field.value || ""}
                      >
                        <FormControl>
                          <SelectTrigger data-testid="select-alter-account-type">
                            <SelectValue placeholder={mt("accounts.selectType")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {ACCOUNT_TYPES.map((t) => (
                            <SelectItem key={t} value={t}>
                              {t}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Sub Type */}
                {SUB_TYPE_PARENTS.includes(alterAccountType || "") && (
                  <FormField
                    control={editForm.control}
                    name="subType"
                    render={({ field }) => {
                      const opts = SUB_TYPE_OPTIONS[alterAccountType || ""] || [];
                      return (
                        <FormItem>
                          <FormLabel>{mt("accounts.subType")}</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value || ""}>
                            <FormControl>
                              <SelectTrigger data-testid="select-alter-sub-type">
                                <SelectValue placeholder={mt("accounts.selectSubType")} />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {opts.map((t) => (
                                <SelectItem key={t} value={t}>
                                  {t}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      );
                    }}
                  />
                )}

                {/* Opening Balance */}
                <EditAccountOpeningBalanceFields editForm={editForm} />

                {/* Parent Group */}
                {alterSelectedAccount?.subType !== "Group" && (
                  <EditAccountParentGroupField
                    editForm={editForm}
                    model={model}
                    alterSelectedAccount={alterSelectedAccount}
                  />
                )}

                {/* Active toggle */}
                <FormField
                  control={editForm.control}
                  name="active"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3">
                      <div>
                        <FormLabel>{mt("accounts.activeStatus")}</FormLabel>
                        <p className="text-xs text-muted-foreground mt-0.5">{mt("accounts.accountAvailableNew")}</p>
                      </div>
                      <FormControl>
                        <Switch
                          checked={!!field.value}
                          onCheckedChange={field.onChange}
                          data-testid="switch-alter-active"
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                {model.appMode === "factory" && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    data-testid="button-manage-account-fx"
                    onClick={() => {
                      setFxAccount({ id: alterSelectedAccount.accountId, name: alterSelectedAccount.name });
                      model.closeEditAccountDialog();
                    }}
                  >
                    <ArrowLeftRight className="me-2 h-4 w-4" />
                    {mt("accounts.fxAgentUsdEur")}
                  </Button>
                )}

                <EditAccountDialogActions
                  model={model}
                  deleteLedgerMutation={deleteLedgerMutation}
                  updateLedgerMutation={updateLedgerMutation}
                />
              </form>
            </Form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={fxAccount !== null} onOpenChange={(open) => !open && setFxAccount(null)}>
        <DialogContent
          className="w-[95vw] max-w-5xl max-h-[90dvh] overflow-y-auto"
          data-testid="dialog-account-fx-manager"
        >
          <DialogHeader>
            <DialogTitle>{mtNode("accounts.fxAgentWallet", { name: fxAccount?.name })}</DialogTitle>
            <DialogDescription>{mt("accounts.convertAccountsUsd")}</DialogDescription>
          </DialogHeader>
          {fxAccount && <FactoryFxAgentWalletCard asOf={todayStr()} readOnly={false} scopeAccountId={fxAccount.id} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ReadOnlyAccountCode({ code }: { code: string }) {
  const { t: mt } = useModuleTranslation(accountsCatalog);
  return (
    <div className="space-y-1.5">
      <Label htmlFor="alter-account-code">{mt("accounts.accountCode")}</Label>
      <Input
        id="alter-account-code"
        value={code}
        readOnly
        className="bg-muted font-mono text-sm"
        data-testid="input-alter-code"
      />
    </div>
  );
}
