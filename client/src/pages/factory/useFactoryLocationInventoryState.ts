// Extracted from ./FactoryLocationInventoryModel.tsx to keep that module under the source-size cap.
import {
  useFactoryLocationInventoryStockData,
  useFactoryLocationInventoryCreateCustomer,
} from "./useFactoryLocationInventoryStockData";

/** The stock data plus the create-customer mutation that depends on it. */
export function useFactoryLocationInventoryState() {
  const stockData = useFactoryLocationInventoryStockData();
  const { modeApiRequest, setNewCustomerName, setSelectedCustomerId, setShowCreateCustomer, toast } = stockData;
  const { createCustomerMutation } = useFactoryLocationInventoryCreateCustomer({
    modeApiRequest,
    setNewCustomerName,
    setSelectedCustomerId,
    setShowCreateCustomer,
    toast,
  });
  return { ...stockData, createCustomerMutation };
}
