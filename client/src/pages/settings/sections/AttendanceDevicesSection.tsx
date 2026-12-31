import { FactoryAttendanceDevicesCard } from "../../factory/factorysettings/FactoryAttendanceDevicesCard";
import { FactoryMachineAttendanceCard } from "../../factory/factoryattendance/machine/FactoryMachineAttendanceCard";

export default function AttendanceDevicesSection() {
  return (
    <div className="space-y-5">
      <FactoryAttendanceDevicesCard />
      <FactoryMachineAttendanceCard />
    </div>
  );
}
