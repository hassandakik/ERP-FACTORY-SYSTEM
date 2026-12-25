import { useFormatters } from "@/lib/format/useFormatters";
import { useAdvancesDataModel } from "./useAdvancesDataModel";
import { useAdvancesMutations } from "./useAdvancesMutations";

export function useAdvancesModel() {
  const data = useAdvancesDataModel();
  const mutations = useAdvancesMutations(data);
  const { formatDateOrDash: formatDate } = useFormatters();
  return {
    ...data,
    ...mutations,
    canChangeExistingRecords: data.recordChanges.allowed,
    formatDate,
  };
}
