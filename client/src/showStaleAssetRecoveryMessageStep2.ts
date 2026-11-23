// Extracted from ./main.tsx

export function showStaleAssetRecoveryMessageStep2() {
  const title = document.createElement("h1");
  title.textContent = "Application update required";
  title.style.fontSize = "22px";
  title.style.fontWeight = "700";
  title.style.margin = "0 0 12px";

  const description = document.createElement("p");
  description.textContent =
    "The browser could not load the latest application files. Refresh once after checking your connection.";
  description.style.fontSize = "16px";
  description.style.lineHeight = "1.5";
  description.style.margin = "0 0 20px";

  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Refresh application";
  button.style.minHeight = "44px";
  button.style.padding = "10px 18px";
  button.style.border = "0";
  button.style.borderRadius = "8px";
  button.style.fontSize = "16px";
  button.style.fontWeight = "600";
  button.style.cursor = "pointer";
  return { title, description, button };
}
