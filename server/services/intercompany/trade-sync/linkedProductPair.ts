export type ProductIdentity = {
  id: number;
  companyId: number;
  code: string;
  name: string;
  uom: string;
  active: boolean;
  deletedAt: Date | null;
};

const unit = (x: string) => x.trim().toLowerCase();
const active = (x: ProductIdentity) => x.active && x.deletedAt === null;

export function matchLinkedProductPair(
  companies: { source: number; destination: number },
  previous: readonly [ProductIdentity, ProductIdentity],
  initiatingCompany: number,
  selectedId: number,
  candidates: readonly ProductIdentity[]
) {
  const selected = candidates.find(
    (row) => row.id === selectedId && row.companyId === initiatingCompany && active(row)
  );
  if (
    !selected ||
    ![companies.source, companies.destination].includes(initiatingCompany) ||
    !selected.code.trim() ||
    !selected.name.trim() ||
    !unit(selected.uom)
  )
    return null;
  const byCompany = (id: number) =>
    candidates.filter((row) => row.companyId === id && row.code === selected.code && active(row));
  const source = byCompany(companies.source);
  const destination = byCompany(companies.destination);
  if (
    source.length !== 1 ||
    destination.length !== 1 ||
    source[0].name !== destination[0].name ||
    previous[0].companyId !== companies.source ||
    previous[1].companyId !== companies.destination ||
    source[0].id === previous[0].id ||
    destination[0].id === previous[1].id ||
    [source[0], destination[0], ...previous].some((row) => unit(row.uom) !== unit(selected.uom))
  )
    return null;
  return { source: source[0], destination: destination[0] };
}
