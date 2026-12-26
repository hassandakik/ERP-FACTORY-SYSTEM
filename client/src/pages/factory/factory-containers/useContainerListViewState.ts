// Extracted from ./ContainerListView.tsx
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { type ContainerWithSupplier } from "./otwHelpers";
import { type ContainerListViewProps } from "./ContainerListViewHelpers";
import { factoryContainersText } from "@/i18n/catalog/factory-containers";

export function useContainerListViewState({
  filteredContainers,
  setExpandedSuppliers,
}: Pick<ContainerListViewProps, "filteredContainers" | "setExpandedSuppliers">) {
  const recordChanges = useExistingRecordChangeAccess();
  const recordChangeReason = recordChanges.reason ?? undefined;
  const toggleSupplier = (key: string) => {
    setExpandedSuppliers((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Group containers by supplier
  const groups: { supplierKey: string; supplierName: string; containers: ContainerWithSupplier[] }[] = [];
  const groupByKey = new Map<string, (typeof groups)[number]>();
  for (const c of filteredContainers || []) {
    const key = c.supplierName || "__none__";
    let group = groupByKey.get(key);
    if (!group) {
      group = {
        supplierKey: key,
        supplierName: c.supplierName || factoryContainersText("factory-containers.noSupplier"),
        containers: [],
      };
      groupByKey.set(key, group);
      groups.push(group);
    }
    group.containers.push(c);
  }
  return { recordChanges, recordChangeReason, toggleSupplier, groups };
}
