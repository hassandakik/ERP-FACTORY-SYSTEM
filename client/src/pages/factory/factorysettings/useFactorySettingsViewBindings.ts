// Extracted from ./FactorySettingsView.tsx
import { useFactorySettingsViewState, type Props } from "./FactorySettingsCostAndAttendanceCards";

export function useFactorySettingsViewBindings(props: Props) {
  const {
    handleEnableAll,
    handleNumberChange,
    handleReset,
    handleSave,
    handleToggle,
    isDirty,
    isLoading,
    loadError,
    retryLoad,
    model,
    mutation,
    navigate,
    settings,
  } = useFactorySettingsViewState(props);
  return {
    handleEnableAll,
    handleNumberChange,
    handleReset,
    handleSave,
    handleToggle,
    isDirty,
    isLoading,
    loadError,
    retryLoad,
    model,
    mutation,
    navigate,
    settings,
  };
}
