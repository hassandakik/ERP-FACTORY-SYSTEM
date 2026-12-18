// Extracted from ./ErpRoutes.tsx
import { Route, Redirect } from "wouter";

export function renderRoute() {
  return (
    <Route path="/pos">
      <Redirect replace to="/tracking" />
    </Route>
  );
}
