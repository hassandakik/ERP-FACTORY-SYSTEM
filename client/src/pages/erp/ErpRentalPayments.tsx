import { useCompany } from "@/contexts/CompanyContext";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { DepotHistoricalRentReview } from "./DepotHistoricalRentReview";
import RentalPaymentsLog from "@/pages/properties/RentalPaymentsLog";
import { RoutedRentalsHub } from "@/pages/properties/RentalsHub";

export default function ErpRentalPayments() {
  const { selectedCompany } = useCompany();
  return (
    <RoutedRentalsHub module="ERP" section="payments">
      {selectedCompany?.id === 9 && hasRolePermission(selectedCompany.role, "company.owner") && (
        <DepotHistoricalRentReview />
      )}
      <RentalPaymentsLog testIdPrefix="erp-rental" rentalModule="ERP" />
    </RoutedRentalsHub>
  );
}
