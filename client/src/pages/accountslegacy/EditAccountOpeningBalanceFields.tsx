// Extracted from ./EditAccountDialog.tsx
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AccountsLegacyModel } from "./useAccountsLegacyModel";

export function EditAccountOpeningBalanceFields({
  editForm,
}: {
  editForm: { model: AccountsLegacyModel }["model"]["editForm"];
}) {
  return (
    <div className="grid grid-cols-2 gap-4">
      <FormField
        control={editForm.control}
        name="openingBalance"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Opening Balance</FormLabel>
            <FormControl>
              <Input
                type="number"
                step="0.01"
                {...field}
                value={field.value ?? "0"}
                data-testid="input-alter-balance"
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={editForm.control}
        name="openingBalanceSide"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Balance Side</FormLabel>
            <Select onValueChange={field.onChange} value={field.value || "Dr"}>
              <FormControl>
                <SelectTrigger data-testid="select-alter-balance-side">
                  <SelectValue placeholder="Dr/Cr" />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="Dr">Dr (Debit)</SelectItem>
                <SelectItem value="Cr">Cr (Credit)</SelectItem>
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}
