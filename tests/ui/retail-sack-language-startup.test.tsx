import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { APPLICATION_LANGUAGE_STORAGE_KEY } from "@shared/applicationLanguageContract";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";

function ReceiptDetails() {
  const [reference, setReference] = React.useState("SACK-17");
  return (
    <>
      <DialogTitle>Sack Management</DialogTitle>
      <DialogDescription data-i18n-ui>{`Offload sack ${reference}`}</DialogDescription>
      <button data-testid="next-receipt" onClick={() => setReference("SACK-29")}>
        Next
      </button>
    </>
  );
}

describe("retail sack language startup", () => {
  it.each([
    { language: "ar", direction: "rtl", title: "إدارة الأكياس", action: "تفريغ الكيس SACK-17" },
    { language: "fr", direction: "ltr", title: "Gestion des sacs", action: "Décharger le sac SACK-17" },
  ])(
    "renders labels and live sack references on initial $language load",
    async ({ language, direction, title, action }) => {
      const client = new QueryClient({
        defaultOptions: { queries: { queryFn: async () => ({ preferredLanguage: language }) } },
      });
      localStorage.setItem(APPLICATION_LANGUAGE_STORAGE_KEY, language);
      const root = document.createElement("div");
      root.id = "root";
      document.body.append(root);
      const page = render(
        <QueryClientProvider client={client}>
          <ApplicationLanguageProvider>
            <h1>Sack Management</h1>
            <Dialog>
              <DialogTrigger>Offload sack SACK-17</DialogTrigger>
              <DialogContent>
                <ReceiptDetails />
              </DialogContent>
            </Dialog>
          </ApplicationLanguageProvider>
        </QueryClientProvider>,
        { container: root }
      );
      try {
        await waitFor(
          () => {
            expect(page.getByRole("heading", { name: title })).toBeDefined();
            expect(page.getByRole("button", { name: action })).toBeDefined();
            expect(document.documentElement.dir).toBe(direction);
          },
          { timeout: 10000 }
        );
        fireEvent.click(page.getByRole("button", { name: action }));
        expect(await screen.findByRole("dialog", { name: title })).toBeDefined();
        fireEvent.click(screen.getByTestId("next-receipt"));
        expect(await screen.findByText(action.replace("17", "29"))).toBeDefined();
      } finally {
        page.unmount();
        client.clear();
        root.remove();
        localStorage.removeItem(APPLICATION_LANGUAGE_STORAGE_KEY);
        document.documentElement.removeAttribute("dir");
        document.documentElement.removeAttribute("lang");
        document.cookie = "erp_application_language=; Max-Age=0; Path=/";
      }
    }
  );
});
