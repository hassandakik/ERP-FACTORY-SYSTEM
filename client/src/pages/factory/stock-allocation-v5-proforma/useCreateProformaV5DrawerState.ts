// Extracted from ./CreateProformaV5Drawer.tsx to keep that module under the source-size cap.
import type { Props } from "../createproformav5drawer/types";
import { useCreateProformaV5Model } from "../createproformav5drawer/useCreateProformaV5Model";

export function useCreateProformaV5DrawerState(props: Props) {
  const model = useCreateProformaV5Model(props);
  return { ...model, onClose: props.onClose };
}
