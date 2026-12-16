// Extracted from ./BaleProductImages.tsx
export interface BaleProduct {
  id: number;
  code: string;
  articleCode: string;
  name: string;
  nameAr?: string | null;
  categoryId?: number;
  active?: boolean;
}
