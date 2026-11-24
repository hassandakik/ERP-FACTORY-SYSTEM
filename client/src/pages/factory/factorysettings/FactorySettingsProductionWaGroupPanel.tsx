// Extracted from ./FactorySettingsView.tsx
import { FactorySettingsProductionWaGroupCard } from "./FactorySettingsWaGroupCards";
import type { WaChat } from "@/pages/factory/factorysettings/types";
import type { useFactorySettingsViewBindings } from "./useFactorySettingsViewBindings";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function FactorySettingsProductionWaGroupPanel({
  filteredWaChats,
  prodWaGroupId,
  prodWaPickerOpen,
  prodWaSearch,
  saveProdWaGroupMutation,
  setProdWaGroupId,
  setProdWaPickerOpen,
  setProdWaSearch,
  waChats,
  waChatsLoading,
}: {
  filteredWaChats: WaChat[];
  prodWaGroupId: string;
  prodWaPickerOpen: boolean;
  prodWaSearch: string;
  saveProdWaGroupMutation: ReturnType<typeof useFactorySettingsViewBindings>["saveProdWaGroupMutation"];
  setProdWaGroupId: Dispatch<SetStateAction<string>>;
  setProdWaPickerOpen: Dispatch<SetStateAction<boolean>>;
  setProdWaSearch: Dispatch<SetStateAction<string>>;
  waChats: WaChat[];
  waChatsLoading: boolean;
}) {
  return (
    <FactorySettingsProductionWaGroupCard
      filteredWaChats={filteredWaChats}
      prodWaGroupId={prodWaGroupId}
      prodWaPickerOpen={prodWaPickerOpen}
      prodWaSearch={prodWaSearch}
      saveProdWaGroupMutation={saveProdWaGroupMutation}
      setProdWaGroupId={setProdWaGroupId}
      setProdWaPickerOpen={setProdWaPickerOpen}
      setProdWaSearch={setProdWaSearch}
      waChats={waChats}
      waChatsLoading={waChatsLoading}
    />
  );
}
