import { queryOptions } from "@tanstack/react-query";
import { API } from "@/lib/api/endpoints";
import { getJsonOrThrow } from "@/lib/apiResponseAdapters";
import type { BaleProduct, FactoryCustomer } from "../createproformav5drawer/types";
import type { ProformaData } from "./useEditProformaV5DrawerStateTypes";
import { factorySalesText } from "@/i18n/catalog/factory-sales";

/** Reads shared by the full-page proforma screens and the form they open once the allocation is loaded. */
export const proformaCustomersQuery = () =>
  queryOptions({
    queryKey: [API.factory.customers.path],
    queryFn: () =>
      getJsonOrThrow<FactoryCustomer[]>(
        API.factory.customers.path,
        factorySalesText("factory-sales.failedToLoadCustomers")
      ),
  });

export const proformaProductsQuery = () =>
  queryOptions({
    queryKey: [API.factory.baleProducts.path],
    queryFn: () =>
      getJsonOrThrow<BaleProduct[]>(
        API.factory.baleProducts.path,
        factorySalesText("factory-sales.failedToLoadProducts")
      ),
  });

export const customerProformaQuery = (proformaId: number) =>
  queryOptions({
    queryKey: [API.factory.customerProformas.path, proformaId],
    queryFn: () =>
      getJsonOrThrow<ProformaData>(
        `${API.factory.customerProformas.path}/${proformaId}`,
        factorySalesText("factory-sales.failedToLoadProforma2")
      ),
  });
