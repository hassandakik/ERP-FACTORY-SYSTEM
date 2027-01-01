import { evaluateExtraItemPrice, useExtraItemAccess } from "./useContainerExtraItemPolicy";

/**
 * Extra expected article lines belonging to ONE loading/container only.
 * This is deliberately not a proforma editor and never updates its master.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { searchAny } from "@shared/searchNormalization";
import { useAppMode } from "@/contexts/AppModeContext";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { getApiRequest } from "@/lib/factoryApi";
import { keyStartsWith } from "@/lib/queryClient";
import { refreshLists } from "@/lib/refreshGroups";
import { ContainerExtraExcelPanel } from "./ContainerExtraExcelPanel";
import { ContainerExtraItemsArticleSearch, type Product, type ExtraItem } from "./ContainerExtraItemsArticleSearch";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField, FormNumberField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { ContainerExtraItemsList } from "./ContainerExtraItemsList";
import { formatUsd } from "@/lib/moneyDisplay";

type AgreedPrice = { article_code: string; price_per_bale: string };

function refreshContainerExtraItems(endpoint: string) {
  refreshLists([
    [endpoint],
    { predicate: keyStartsWith(API.factory.customerOrders.path) },
    ["/api/factory/customer-proformas/capacity"],
  ]);
}

export function ContainerExtraItemsDialog({
  orderId,
  customerId,
  status,
}: {
  orderId?: string | number | null;
  customerId?: number | null;
  status?: string | null;
}) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const appMode = useAppMode();
  const recordChanges = useExistingRecordChangeAccess();
  const request = getApiRequest(appMode);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedCode, setSelectedCode] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [priceInput, setPriceInput] = useState("");
  const form = useLinkedDialogForm({ quantity, priceInput });
  const { authorized, editable, enabled } = useExtraItemAccess(recordChanges, status, open, orderId, customerId);
  const endpoint = `/api/factory/customer-orders/${orderId}/container-extra-items`;

  const { data: extras = [] } = useQuery<ExtraItem[]>({
    queryKey: [endpoint],
    queryFn: async () => {
      const response = await fetch(endpoint, { credentials: "include" });
      if (!response.ok) throw new Error(t("factory-containers.couldNotLoadThis"));
      return response.json();
    },
    enabled,
  });
  const { data: products = [] } = useQuery<Product[]>({
    queryKey: [API.factory.baleProducts.path, "picker"],
    queryFn: createQueryFn({ t }),
    enabled,
    staleTime: 60_000,
  });
  const { data: prices = [] } = useQuery<AgreedPrice[]>({
    queryKey: [endpoint, "prices"],
    queryFn: async () => {
      const response = await fetch(`${endpoint}/prices`, { credentials: "include" });
      if (!response.ok) throw new Error(t("factory-containers.couldNotLoadSaved"));
      return response.json();
    },
    enabled,
    staleTime: 30_000,
  });
  const priceByCode = useMemo(
    () => new Map(prices.map((row) => [row.article_code.trim().toUpperCase(), row.price_per_bale])),
    [prices]
  );
  const selectedProduct = products.find((p) => p.articleCode?.trim().toUpperCase() === selectedCode);
  const price = selectedCode ? priceByCode.get(selectedCode) : undefined;
  const { selling, suggestedPrice, manualPriceValid } = evaluateExtraItemPrice(selectedProduct, price, priceInput);
  const matchingProducts = useMemo(() => {
    return products
      .filter((p) => p.articleCode && p.active !== false && searchAny(search, p.articleCode, p.name))
      .slice(0, 60);
  }, [products, search]);

  const refresh = () => refreshContainerExtraItems(endpoint);
  const save = useSaveAction({
    mutationFn: async () => {
      const res = await request("PUT", endpoint, {
        articleCode: selectedCode,
        quantity: Number(quantity),
        ...(priceInput.trim() ? { pricePerBale: priceInput.trim() } : {}),
      });
      return res.json();
    },
    success: {
      title: t("factory-containers.containerItemSaved"),
      description: t("factory-containers.onlyThisLoadingS"),
    },
    onSaved: () => {
      refresh();
      setSelectedCode("");
      setQuantity("1");
      setPriceInput("");
      setSearch("");
    },
    errorTitle: t("factory-containers.couldNotSaveExtra"),
  });
  const remove = useSaveAction({
    mutationFn: async (articleCode: string) => {
      await request("DELETE", `${endpoint}/${encodeURIComponent(articleCode)}`);
    },
    success: t("factory-containers.extraItemRemovedFrom"),
    onSaved: () => {
      refresh();
    },
    errorTitle: t("factory-containers.couldNotRemoveItem"),
  });
  if (!authorized || !orderId || !customerId || !editable) return null;

  const validQty = Number.isSafeInteger(Number(quantity)) && Number(quantity) > 0 && Number(quantity) <= 100000;
  const hasAgreedPrice = price !== undefined && Number(price) > 0;

  const renderProductFields = (product: NonNullable<typeof selectedProduct>) => (
    <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
      <p className="text-sm font-medium">
        {product.articleCode} — {product.name}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <FormNumberField
          control={form.control}
          name="quantity"
          label={t("factory-containers.extraBales")}
          onValueChange={setQuantity}
          inputProps={{ min: "1", max: "100000", step: "1" }}
          testId="input-container-extra-qty"
          className="w-32"
        />
        <FormTextField
          control={form.control}
          name="priceInput"
          label={t("factory-containers.pricePerBaleOptional")}
          onValueChange={setPriceInput}
          inputProps={{
            inputMode: "decimal",
            placeholder:
              suggestedPrice > 0
                ? t("factory-containers.auto2", { suggestedPrice: String(suggestedPrice.toFixed(2)) })
                : "0.00",
          }}
          testId="input-container-extra-price"
          className="min-w-[160px] flex-1"
        />
        <Button
          type="button"
          disabled={!validQty || !manualPriceValid}
          isLoading={save.isPending && t("factory-containers.saveToThisContainer")}
          onClick={() => save.mutate()}
          data-testid="button-save-container-extra"
        >
          {t("factory-containers.saveToThisContainer")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {tNode("factory-containers.leaveBlankToUse", {
          value: hasAgreedPrice
            ? t("factory-containers.agreedPrice", { price: formatUsd(Number(price)) })
            : selling > 0
              ? t("factory-containers.noAgreedPriceSelling", { selling: formatUsd(selling) })
              : t("factory-containers.noAgreedOrSelling"),
        })}
      </p>
      {!manualPriceValid && <p className="text-xs text-destructive">{t("factory-containers.enterAValidNon")}</p>}
      {!suggestedPrice && !priceInput.trim() && (
        <p className="text-xs text-warning-soft-foreground">{t("factory-containers.noPriceSetYou")}</p>
      )}
      <p className="text-xs text-muted-foreground">{t("factory-containers.savingAnExistingRow")}</p>
    </div>
  );
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        data-testid="button-add-container-items"
      >
        <Plus className="me-1.5 h-4 w-4" />
        {t("factory-containers.addContainerItems")}
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        form={form}
        title={tNode("factory-containers.additionalItemsForLoading", { orderId })}
        description={t("factory-containers.theseQuantitiesApplyOnly")}
        onSubmit={() => undefined}
        submit={{ hidden: true }}
        cancel={{ hidden: true }}
        contentClassName="max-h-[90vh] max-w-2xl overflow-y-auto"
        contentTestId="dialog-container-extra-items"
      >
        <ContainerExtraExcelPanel endpoint={endpoint} products={products} prices={prices} onImported={refresh} />

        <ContainerExtraItemsArticleSearch
          search={search}
          setSearch={setSearch}
          matchingProducts={matchingProducts}
          priceByCode={priceByCode}
          setSelectedCode={setSelectedCode}
          extras={extras}
          setQuantity={setQuantity}
          setPriceInput={setPriceInput}
          selectedCode={selectedCode}
        />
        {selectedProduct && renderProductFields(selectedProduct)}

        <ContainerExtraItemsList
          extras={extras}
          removePending={remove.isPending}
          onRemove={remove.mutate}
          onEdit={(item) => {
            setSearch(item.articleCode);
            setSelectedCode(item.articleCode.trim().toUpperCase());
            setQuantity(String(item.expectedQty));
            setPriceInput(String(item.pricePerBale));
          }}
        />
      </FormDialog>
    </>
  );
}

function createQueryFn({ t }: { t: typeof factoryContainersText }) {
  return async () => {
    const response = await fetch("/api/factory/bale-products?profile=picker", { credentials: "include" });
    if (!response.ok) throw new Error(t("factory-containers.couldNotLoadArticle"));
    return response.json();
  };
}
