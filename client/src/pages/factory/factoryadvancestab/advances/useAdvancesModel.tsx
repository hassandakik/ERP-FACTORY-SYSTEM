import { useAdvancesDataModel } from "./useAdvancesDataModel";
import { useAdvancesMutations } from "./useAdvancesMutations";

export function useAdvancesModel() {
  const data = useAdvancesDataModel();
  const mutations = useAdvancesMutations(data);
  const { formatDate } = useAdvancesModelPart3(data);
  return {
    ...data,
    ...mutations,
    canChangeExistingRecords: data.recordChanges.allowed,
    formatDate,
  };
}

function useAdvancesModelPart3({
  formatDisplayDate,
}: Pick<Awaited<ReturnType<typeof useAdvancesDataModel>>, "formatDisplayDate">) {
  const formatDate = (val: string | null | undefined) => {
    if (!val) return "\u2014";
    try {
      return formatDisplayDate(val);
    } catch {
      return "\u2014";
    }
  };
  return { formatDate };
}
