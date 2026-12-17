export function transferRecommendations(
  approvalCount: number,
  editing: { quantityKeptPct: number; sourceKeptPct: number },
  performance: { sampleSize: number; forecastBiasPct: number; forecastAccuracyPct: number }
) {
  const recommendations: string[] = [];
  if (approvalCount < 5) {
    recommendations.push(
      "Collect at least five approved smart transfers before changing forecasting or source-selection weights."
    );
    return recommendations;
  }
  if (editing.quantityKeptPct < 70)
    recommendations.push(
      "Users frequently reduce suggested quantities; review demand coverage and concentration caps before increasing automation."
    );
  if (editing.sourceKeptPct < 70)
    recommendations.push(
      "Users frequently change source locations; review source reserve days, pending commitments and route-history weighting."
    );
  if (performance.sampleSize >= 5) {
    if (performance.forecastBiasPct > 20)
      recommendations.push(
        "Forecasts are running high versus observed destination sales; reduce recent-sales acceleration or coverage weighting cautiously."
      );
    if (performance.forecastBiasPct < -20)
      recommendations.push(
        "Forecasts are running low versus observed destination sales; increase recent-demand sensitivity cautiously."
      );
    if (performance.forecastAccuracyPct >= 80 && editing.quantityKeptPct >= 80)
      recommendations.push(
        "The current rules are stable enough for a limited pilot of stronger default recommendations, while keeping manual approval."
      );
  }
  if (recommendations.length === 0)
    recommendations.push(
      "Keep the current deterministic rules and continue collecting feedback; no tuning change is justified yet."
    );
  return recommendations;
}
