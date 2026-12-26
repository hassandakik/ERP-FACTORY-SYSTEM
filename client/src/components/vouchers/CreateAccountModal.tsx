import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { z } from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Loader2 } from "lucide-react";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersText, vouchersCatalog } from "@/i18n/catalog/vouchers";

const accountTypes = [
  "Indirect Expense",
  "Direct Expense",
  "Income",
  "Asset",
  "Liability",
  "Equity",
  "Bank",
  "Cash",
  "Accounts Payable",
  "Loans",
] as const;

const subTypeOptions: Record<string, string[]> = {
  Expense: ["Direct Expense", "Indirect Expense"],
  Income: ["Direct Income", "Indirect Income"],
  Asset: ["Current Asset", "Fixed Asset", "Input Tax", "Tax Receivable"],
  Liability: ["Current Liability", "Long-term Liability", "Loans Payable", "Output Tax", "Tax Payable"],
};

function normalizeLedgerType(selection: string): { accountType: string; subType?: string } {
  if (selection === "Indirect Expense") return { accountType: "Expense", subType: "Indirect Expense" };
  if (selection === "Direct Expense") return { accountType: "Expense", subType: "Direct Expense" };
  if (["Asset", "Liability", "Equity", "Income", "Expense"].includes(selection)) return { accountType: selection };
  return { accountType: selection };
}

const createAccountSchema = z.object({
  name: z
    .string()
    .min(1, { error: () => vouchersText("vouchers.nameIsRequired") })
    .refine((val) => val.trim().length > 0, { error: () => vouchersText("vouchers.nameCannotBeEmpty") }),
  accountType: z.string().min(1, { error: () => vouchersText("vouchers.accountTypeIsRequired") }),
  subType: z.string().optional(),
});

type CreateAccountFormData = z.infer<typeof createAccountSchema>;

interface CreateAccountModalProps {
  open: boolean;
  onClose: () => void;
  companyId: number;
  onAccountCreated: (account: { id: number; name: string; type: string }) => void;
  defaultAccountType?: string;
  apiRequestFn?: typeof apiRequest;
}

export function CreateAccountModal({
  open,
  onClose,
  companyId,
  onAccountCreated,
  defaultAccountType,
  apiRequestFn,
}: CreateAccountModalProps) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const req = apiRequestFn ?? apiRequest;

  const form = useForm<CreateAccountFormData>({
    resolver: zodResolver(createAccountSchema),
    defaultValues: {
      name: "",
      accountType: defaultAccountType || "",
      subType: "",
    },
  });

  const selectedAccountType = form.watch("accountType");
  const availableSubTypes = subTypeOptions[normalizeLedgerType(selectedAccountType).accountType] || [];

  const createMutation = useMutation({
    mutationFn: async (data: CreateAccountFormData) => {
      const normalized = normalizeLedgerType(data.accountType);
      const payload = {
        companyId,
        name: data.name.trim(),
        accountType: normalized.accountType,
        subType: normalized.subType || data.subType || undefined,
      };
      const res = await req("POST", API.ledgerAccounts.list.path, payload);
      return await res.json();
    },
    onSuccess: async (newAccount) => {
      await queryClient.invalidateQueries({ queryKey: ["/api/accounts/voucher-sidebar", companyId] });
      await queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path, companyId] });

      toast({
        title: t("vouchers.accountCreated"),
        description: t("vouchers.hasBeenCreatedAnd", { name: newAccount.name }),
      });

      onAccountCreated({
        id: newAccount.id,
        name: newAccount.name,
        type: "ledger",
      });

      form.reset();
      onClose();
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({
        title: t("vouchers.saveFailed"),
        description: error.message || t("vouchers.failedToCreateAccount"),
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: CreateAccountFormData) => {
    createMutation.mutate(data);
  };

  const handleClose = () => {
    form.reset();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && handleClose()}>
      <DialogContent className="sm:max-w-md" data-testid="modal-create-account">
        <DialogHeader>
          <DialogTitle>{t("vouchers.createNewAccount")}</DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={voidAsync(form.handleSubmit(onSubmit))} className="space-y-4" noValidate>
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("vouchers.accountName")}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder={t("vouchers.eGOfficeSupplies")}
                      autoFocus
                      data-testid="input-account-name"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="accountType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("vouchers.accountType")}</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger data-testid="select-account-type">
                        <SelectValue placeholder={t("vouchers.selectType")} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {accountTypes.map((type) => (
                        <SelectItem key={type} value={type} data-testid={`option-type-${type}`}>
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {availableSubTypes.length > 0 && <AccountSubTypeField availableSubTypes={availableSubTypes} form={form} />}

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={createMutation.isPending}
                data-testid="button-cancel"
              >
                {t("vouchers.cancel")}
              </Button>
              <Button type="submit" disabled={createMutation.isPending} data-testid="button-create-account">
                {createMutation.isPending ? (
                  <>
                    <Loader2 className="me-2 h-4 w-4 animate-spin" />
                    {t("vouchers.creating")}
                  </>
                ) : (
                  t("vouchers.createAccount")
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function AccountSubTypeField({
  availableSubTypes,
  form,
}: {
  availableSubTypes: string[];
  form: UseFormReturn<CreateAccountFormData>;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <FormField
      control={form.control}
      name="subType"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("vouchers.subTypeOptional")}</FormLabel>
          <Select onValueChange={field.onChange} value={field.value}>
            <FormControl>
              <SelectTrigger data-testid="select-sub-type">
                <SelectValue placeholder={t("vouchers.selectSubType")} />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              {availableSubTypes.map((subType) => (
                <SelectItem key={subType} value={subType}>
                  {subType}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
