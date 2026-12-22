import { FactoryMachineAttendanceCard } from "../factoryattendance/machine/FactoryMachineAttendanceCard";
import { AutomaticPriorityPrintingCard } from "./AutomaticPriorityPrintingCard";
import { FactoryAttendanceDevicesCard } from "./FactoryAttendanceDevicesCard";

/** Settings for hardware on the factory floor: label printers and attendance terminals. */
export function FactorySettingsDeviceCards() {
  return (
    <>
      <AutomaticPriorityPrintingCard />
      <FactoryAttendanceDevicesCard />
      <FactoryMachineAttendanceCard />
    </>
  );
}
