import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const catalog = (language) =>
  JSON.parse(readFileSync(new URL(`../client/src/i18n/catalog/stock-directory.${language}.json`, import.meta.url), "utf8"));
const tokens = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

test("stock directory labels have matching Arabic and French keys and placeholders", () => {
  const english = catalog("en");
  for (const language of ["ar", "fr"]) {
    const translated = catalog(language);
    assert.deepEqual(Object.keys(translated).sort(), Object.keys(english).sort());
    for (const key of Object.keys(english)) {
      assert.ok(translated[key]);
      assert.deepEqual(tokens(translated[key]), tokens(english[key]), key);
      if (language === "ar") assert.match(translated[key], /\p{Script=Arabic}/u);
    }
  }
});
