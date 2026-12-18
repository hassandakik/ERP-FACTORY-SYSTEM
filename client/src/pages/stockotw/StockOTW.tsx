import { useLocation, useSearch } from "wouter";
import { StockOTWContent } from "./StockOTWContent";

export default function StockOTW() {
  const [, navigate] = useLocation();
  const search = useSearch();
  const params = new URLSearchParams(search);
  const showCombined = params.get("view") === "combined";
  return (
    <StockOTWContent
      showCombined={showCombined}
      onToggleCombined={() => {
        if (showCombined) params.delete("view");
        else params.set("view", "combined");
        navigate(`/inventory?${params.toString()}`, { replace: true });
      }}
    />
  );
}
