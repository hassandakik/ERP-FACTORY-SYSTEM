import { SearchField } from "@/components/ui/search-field";
import { useState, useRef, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, Upload, Trash2, ImagePlus, Images, ChevronLeft } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import type { FactoryBaleProductImage } from "@shared/schema";
import { PageHeader } from "@/components/PageHeader";
import { productMatchesSearch } from "@shared/factoryProductSearch";
import { confirmAction } from "@/components/ConfirmHost";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { activationProps } from "@/lib/keyboardActivation";
import { uploadFactoryForm } from "@/lib/factory/uploadFactoryForm";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { type BaleProduct } from "./BaleProduct";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog, factorySetupText } from "@/i18n/catalog/factory-setup";
import { saveErrorToast } from "@/lib/saveErrorToast";

const IMAGE_FILE_INPUT = {
  type: "file",
  accept: "image/*",
  multiple: true,
  className: "hidden",
  get "aria-label"() {
    return factorySetupText("factory-setup.uploadImages");
  },
  "data-testid": "input-file-upload",
};

export default function BaleProductImages() {
  const { t, tNode } = useModuleTranslation(factorySetupCatalog);
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<BaleProduct | null>(null);
  const [showList, setShowList] = useState(true);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const productsQuery = useQuery<BaleProduct[]>({
    queryKey: [API.factory.baleProducts.path],
  });

  const imagesQueryKey = selectedProduct
    ? `/api/factory/bale-product-images?articleCode=${encodeURIComponent(selectedProduct.articleCode)}`
    : null;

  const imagesQuery = useQuery<FactoryBaleProductImage[]>({
    queryKey: [imagesQueryKey],
    enabled: !!imagesQueryKey,
  });

  const uploadMutation = useMutation({
    mutationFn: createUploadRequest({ selectedProduct, t }),
    onSuccess: () => {
      if (imagesQueryKey) void queryClient.invalidateQueries({ queryKey: [imagesQueryKey] });
      toast({ title: t("factory-setup.imageUploaded") });
    },
    onError: saveErrorToast(toast, { title: t("factory-setup.uploadFailed") }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/factory/bale-product-images/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || t("factory-setup.deleteFailed"));
      }
      return res.json();
    },
    onSuccess: () => {
      if (imagesQueryKey) void queryClient.invalidateQueries({ queryKey: [imagesQueryKey] });
      toast({ title: t("factory-setup.imageDeleted") });
    },
    onError: saveErrorToast(toast, { title: t("factory-setup.deleteFailed") }),
  });

  const handleFiles = useCallback(
    (files: FileList | null) => {
      if (!files || files.length === 0) return;
      Array.from(files).forEach((f) => {
        if (f.type.startsWith("image/")) uploadMutation.mutate(f);
      });
    },
    [uploadMutation]
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      handleFiles(e.dataTransfer.files);
    },
    [handleFiles]
  );

  const filteredProducts = (productsQuery.data ?? []).filter((p) => productMatchesSearch(p, search));
  const images = imagesQuery.data ?? [];
  const imageLabel = images.length === 1 ? "image" : "images";
  const renderLoadingState = () => (
    <div
      className={`min-w-0 shrink-0 flex-col md:w-72 md:border-e ${showList ? "flex border-b md:border-b-0" : "hidden md:flex"}`}
    >
      <div className="border-b p-3 sm:p-4">
        <h2 className="mb-3 text-lg font-semibold" data-testid="text-product-list-title">
          {t("factory-setup.baleProducts")}
        </h2>
        <SearchField
          value={search}
          onValueChange={setSearch}
          placeholder={t("factory-setup.searchProducts")}
          data-testid="input-search-products"
        />
      </div>

      <div className="flex-1 overflow-y-auto">
        {productsQuery.isLoading ? (
          <LoadingState className="m-3" />
        ) : productsQuery.isError && !productsQuery.data ? (
          <ErrorState
            onAction={() => void productsQuery.refetch()}
            actionLabel={t("factory-setup.tryAgain")}
            className="m-3"
          />
        ) : filteredProducts.length === 0 ? (
          <EmptyState title={t("factory-setup.noProductsFound")} className="m-3" />
        ) : (
          <div className="divide-y">
            {filteredProducts.map((p) => (
              <button
                key={p.id}
                className={`w-full px-4 py-3 text-start transition-colors hover-elevate ${
                  selectedProduct?.id === p.id ? "bg-accent text-accent-foreground" : ""
                }`}
                onClick={() => {
                  setSelectedProduct(p);
                  setShowList(false);
                }}
                data-testid={`button-product-${p.id}`}
              >
                <div className="truncate text-sm font-medium">{p.name}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{p.articleCode}</div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
  const renderCardContent = () =>
    imagesQuery.isError && !imagesQuery.data ? (
      <ErrorState onAction={() => void imagesQuery.refetch()} actionLabel={t("factory-setup.tryAgain")} />
    ) : images.length === 0 ? (
      <EmptyState title={t("factory-setup.noImagesYetUpload")} />
    ) : (
      <div>
        <div className="mb-3 flex items-center justify-between">
          <span className="text-sm font-medium text-muted-foreground">
            {images.length} {imageLabel}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:grid-cols-3 sm:gap-4 md:grid-cols-4">
          {images.map((img) => (
            <Card key={img.id} className="group relative overflow-hidden" data-testid={`card-image-${img.id}`}>
              <div className="relative aspect-square bg-muted">
                <img
                  src={img.url}
                  alt={img.fileName ?? t("factory-setup.productImage")}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 flex items-center justify-center bg-black/20 transition-colors md:bg-black/0 md:group-hover:bg-black/40">
                  <Button
                    size="icon"
                    variant="destructive"
                    className="opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 touch:opacity-100"
                    onClick={voidAsync(async () => {
                      const confirmed = await confirmAction({
                        title: t("factory-setup.deleteThisImage"),
                        description: img.fileName ?? undefined,
                        confirmText: t("factory-setup.delete"),
                        tone: "destructive",
                      });
                      if (confirmed) deleteMutation.mutate(img.id);
                    })}
                    disabled={deleteMutation.isPending}
                    aria-label={t("factory-setup.delete2", {
                      fileName: String(img.fileName ?? t("factory-setup.productImage")),
                    })}
                    data-testid={`button-delete-image-${img.id}`}
                  >
                    {deleteMutation.isPending && deleteMutation.variables === img.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>
              <CardContent className="p-2">
                <p
                  className="truncate text-xs text-muted-foreground"
                  title={img.fileName ?? undefined}
                  data-testid={`text-image-filename-${img.id}`}
                >
                  {img.fileName ?? t("factory-setup.image")}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col md:flex-row" data-testid="bale-product-images-page">
      {/* ── Left: Product List ─────────────────────────────────── */}
      {renderLoadingState()}

      {/* ── Right: Image Manager ───────────────────────────────── */}
      <div className={`min-w-0 flex-1 flex-col overflow-y-auto ${!showList ? "flex" : "hidden md:flex"}`}>
        {!selectedProduct ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground">
            <Images className="mb-4 h-12 w-12 opacity-30" />
            <p className="text-sm">{t("factory-setup.selectAProductTo")}</p>
          </div>
        ) : (
          <div className="space-y-4 p-3 sm:space-y-6 sm:p-6">
            {/* Mobile back button */}
            <div className="-mb-1 md:hidden sm:-mb-2">
              <Button variant="ghost" size="sm" onClick={() => setShowList(true)} data-testid="button-back-to-products">
                <ChevronLeft className="h-4 w-4 me-1 rtl:-scale-x-100" />
                {t("factory-setup.backToProducts")}
              </Button>
            </div>
            {/* Header */}
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <PageHeader title={selectedProduct.name} />
                <p className="mt-1 wrap-break-word text-sm text-muted-foreground">
                  {tNode("factory-setup.articleCode", {
                    articleCode: <span className="font-mono font-medium">{selectedProduct.articleCode}</span>,
                  })}
                </p>
              </div>
              <Button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadMutation.isPending}
                className="w-full sm:w-auto"
                data-testid="button-upload-image"
              >
                {uploadMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin me-2" />
                ) : (
                  <Upload className="h-4 w-4 me-2" />
                )}
                {t("factory-setup.uploadImages")}
              </Button>
              <input ref={fileInputRef} onChange={(e) => handleFiles(e.target.files)} {...IMAGE_FILE_INPUT} />
            </div>

            {/* Drop zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              {...activationProps(() => fileInputRef.current?.click())}
              className={`cursor-pointer rounded-md border-2 border-dashed p-5 text-center transition-colors sm:p-8 ${
                dragging ? "border-primary bg-primary/5" : "border-muted-foreground/30 hover:border-primary/50"
              }`}
              data-testid="dropzone-images"
            >
              <ImagePlus className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {t("factory-setup.dragDropImagesHere")}{" "}
                <span className="font-medium text-primary">{t("factory-setup.clickToBrowse")}</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{t("factory-setup.pngJpgWebpMax")}</p>
            </div>
            {/* Image grid */}
            {imagesQuery.isLoading ? <LoadingState /> : renderCardContent()}
          </div>
        )}
      </div>
    </div>
  );
}

function createUploadRequest({
  selectedProduct,
  t,
}: {
  selectedProduct: BaleProduct | null;
  t: typeof factorySetupText;
}) {
  return async (file: File) => {
    if (!selectedProduct) throw new Error(t("factory-setup.noProductSelected"));
    const formData = new FormData();
    formData.append("image", file);
    formData.append("articleCode", selectedProduct.articleCode);
    formData.append("productId", String(selectedProduct.id));
    return uploadFactoryForm("/api/factory/bale-product-images", formData, t("factory-setup.uploadFailed"));
  };
}
