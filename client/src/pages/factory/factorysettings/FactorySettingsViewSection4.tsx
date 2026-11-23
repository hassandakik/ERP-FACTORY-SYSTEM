// Extracted from ./FactorySettingsView.tsx
import { FactorySettingsViewCardSection4 } from "./FactorySettingsViewCardSection3";
import type { WaChat } from "@/pages/factory/factorysettings/types";
import type { useFactorySettingsViewPart1 } from "./useFactorySettingsViewPart1";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function FactorySettingsViewSection4({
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
  saveProdWaGroupMutation: ReturnType<typeof useFactorySettingsViewPart1>["saveProdWaGroupMutation"];
  setProdWaGroupId: Dispatch<SetStateAction<string>>;
  setProdWaPickerOpen: Dispatch<SetStateAction<boolean>>;
  setProdWaSearch: Dispatch<SetStateAction<string>>;
  waChats: WaChat[];
  waChatsLoading: boolean;
}) {
  return (
    <FactorySettingsViewCardSection4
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
