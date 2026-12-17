import { useCompany } from "@/contexts/CompanyContext";
import { DepotHistoricalRentReview } from "./DepotHistoricalRentReview";
import RentalPaymentsLog from "@/pages/properties/RentalPaymentsLog";
import { RoutedRentalsHub } from "@/pages/properties/RentalsHub";

export default function ErpRentalPayments() {
  const { selectedCompany } = useCompany();
  return (
    <RoutedRentalsHub module="ERP" section="payments">
      {selectedCompany?.id === 9 && selectedCompany.role === "Owner" && <DepotHistoricalRentReview />}
      <RentalPaymentsLog testIdPrefix="erp-rental" rentalModule="ERP" />
    </RoutedRentalsHub>
  );
}
