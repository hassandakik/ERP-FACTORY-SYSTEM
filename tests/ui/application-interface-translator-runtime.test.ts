import { beforeEach, describe, expect, it } from "vitest";
import { translateInterfaceTree } from "../../client/src/components/ApplicationInterfaceTranslator";

describe("application interface translator runtime behavior", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("renders reviewed interface labels in French and Arabic", () => {
    const surface = document.createElement("section");
    surface.innerHTML = `
      <h1>Checkout</h1>
      <button title="Print Receipt">Print Receipt</button>
      <input placeholder="Search customers" />
    `;
    document.body.appendChild(surface);

    translateInterfaceTree(surface, "fr");
    expect(surface.textContent).toContain("Encaisser");
    expect(surface.textContent).toContain("Imprimer le reçu");
    expect(surface.querySelector("button")?.getAttribute("title")).toBe("Imprimer le reçu");
    expect(surface.querySelector("input")?.getAttribute("placeholder")).toBe("Rechercher clients");
    const labelled = document.createElement("button");
    labelled.setAttribute("aria-label", "Print Receipt");
    surface.appendChild(labelled);
    translateInterfaceTree(surface, "fr");
    expect(labelled.getAttribute("aria-label")).toBe("Imprimer le reçu");

    translateInterfaceTree(surface, "ar");
    expect(surface.textContent).toContain("إتمام البيع");
    expect(surface.textContent).toContain("طباعة الإيصال");
  });

  it("translates shared ERP column-filter controls", () => {
    const surface = document.createElement("section");
    surface.innerHTML = `
      <button>Clear column filters</button>
      <h2>Stock count report column controls</h2>
    `;
    document.body.appendChild(surface);

    translateInterfaceTree(surface, "fr");
    expect(surface.textContent).toContain("Effacer les filtres de colonnes");
    expect(surface.textContent).toContain("Contrôles des colonnes du rapport de comptage");

    translateInterfaceTree(surface, "ar");
    expect(surface.textContent).toContain("مسح عوامل تصفية الأعمدة");
    expect(surface.textContent).toContain("عناصر تحكم أعمدة تقرير جرد المخزون");
  });

  it("never rewrites stored names in cells or picker options, even when a dictionary knows the word", () => {
    const surface = document.createElement("section");
    surface.innerHTML = `
      <table><thead><tr><th>Print Receipt</th></tr></thead>
        <tbody><tr><td>Print Receipt</td><td data-i18n-ui>Print Receipt</td></tr></tbody></table>
      <select><option>Print Receipt</option><option data-i18n-ui>Print Receipt</option></select>
      <div role="listbox"><div role="option">Print Receipt</div><div role="option" data-i18n-ui>Print Receipt</div></div>
    `;
    document.body.appendChild(surface);

    translateInterfaceTree(surface, "fr");
    expect(surface.querySelector("th")?.textContent).toBe("Imprimer le reçu");
    expect(surface.querySelector("td:not([data-i18n-ui])")?.textContent).toBe("Print Receipt");
    expect(surface.querySelector("td[data-i18n-ui]")?.textContent).toBe("Imprimer le reçu");
    expect(surface.querySelector("option:not([data-i18n-ui])")?.textContent).toBe("Print Receipt");
    expect(surface.querySelector("option[data-i18n-ui]")?.textContent).toBe("Imprimer le reçu");
    expect(surface.querySelector("[role=option]:not([data-i18n-ui])")?.textContent).toBe("Print Receipt");
    expect(surface.querySelector("[role=option][data-i18n-ui]")?.textContent).toBe("Imprimer le reçu");
  });

  it("treats plain content and table data as business values by default", () => {
    const surface = document.createElement("section");
    surface.innerHTML = `
      <span>Sales</span>
      <table><tbody><tr><td>Reports</td></tr></tbody></table>
      <div data-i18n-ui>Dashboard</div>
    `;
    document.body.appendChild(surface);

    translateInterfaceTree(surface, "fr");
    expect(surface.querySelector("span")?.textContent).toBe("Sales");
    expect(surface.querySelector("td")?.textContent).toBe("Reports");
    expect(surface.querySelector("[data-i18n-ui]")?.textContent).toBe("Tableau de bord");
  });

  it("never translates explicitly protected business values", () => {
    const surface = document.createElement("section");
    surface.innerHTML = `
      <button data-stock-name>Sales</button>
      <button data-account-name>Reports</button>
      <button data-account-code>Sales</button>
      <button data-stock-group>Customers</button>
      <button data-container-number>Suppliers</button>
      <button data-article-code>Checkout</button>
      <button data-voucher-number>Print Receipt</button>
      <button data-business-value>Dashboard</button>
    `;
    document.body.appendChild(surface);

    translateInterfaceTree(surface, "fr");
    expect(surface.querySelector("[data-stock-name]")?.textContent).toBe("Sales");
    expect(surface.querySelector("[data-account-name]")?.textContent).toBe("Reports");
    expect(surface.querySelector("[data-account-code]")?.textContent).toBe("Sales");
    expect(surface.querySelector("[data-stock-group]")?.textContent).toBe("Customers");
    expect(surface.querySelector("[data-container-number]")?.textContent).toBe("Suppliers");
    expect(surface.querySelector("[data-article-code]")?.textContent).toBe("Checkout");
    expect(surface.querySelector("[data-voucher-number]")?.textContent).toBe("Print Receipt");
    expect(surface.querySelector("[data-business-value]")?.textContent).toBe("Dashboard");
  });

  it("uses the report/export and backend-message dictionaries and protects property, unit and tenant names", () => {
    const surface = document.createElement("section");
    surface.innerHTML = `
      <h2 data-i18n-ui>Account Breakdown</h2>
      <button data-i18n-ui>Search Stock Items</button>
      <button data-property-name>Account Breakdown</button>
      <button data-unit-name>Search Stock Items</button>
      <button data-tenant-name>Account Breakdown</button>
      <input data-account-code placeholder="Account Breakdown" />
    `;
    document.body.appendChild(surface);

    translateInterfaceTree(surface, "ar");
    expect(surface.querySelector("h2")?.textContent).toBe("تفصيل الحسابات");
    expect(surface.querySelector("button")?.textContent).not.toBe("Search Stock Items");
    expect(surface.querySelector("[data-property-name]")?.textContent).toBe("Account Breakdown");
    expect(surface.querySelector("[data-unit-name]")?.textContent).toBe("Search Stock Items");
    expect(surface.querySelector("[data-tenant-name]")?.textContent).toBe("Account Breakdown");
    expect(surface.querySelector("input")?.getAttribute("placeholder")).toBe("Account Breakdown");
  });
});
