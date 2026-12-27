# Translations

Every screen works in English, Arabic and French. A pull request that shows English-only text fails the
**Repository Audits** check.

## Adding text to a page

1. Add the text to the catalog of its module, in all three files:
   `client/src/i18n/catalog/<module>.en.json`, `<module>.ar.json` and `<module>.fr.json`.
2. Show it with the key:

   ```tsx
   const { t } = useModuleTranslation(payrollCatalog);
   return <Button>{t("payroll.saveSheet")}</Button>;
   ```

   Outside a component, call the text function of the module: `payrollText("payroll.saveSheet")`. Call it when the text
   is shown, not once when the file loads, or it keeps the first language.
3. Put values in placeholders, `"{count} bales in {location}"`, and never join pieces of a sentence. Word order differs
   between languages.
4. For a count, add `_one` and `_other` keys, and `_two` and `_few` for Arabic.
5. Format dates with `formatDatePattern` from `@/lib/format/dates`. For a month or weekday name use `formatNamedDate`,
   and for "5m ago" `formatTimeAgo`, both from `@/lib/format/namedDates`. For `Intl` or `toLocale…String`, pass
   `interfaceLocale()` from `@/lib/format/formatSettings`.
6. Show a stored status, event or type with `<CodeLabel code={…} />`, or `codeLabel(code)` in an export, from
   `@/components/CodeLabel`. Never replace the underscores with spaces.
7. In `useMemo`, use `t` and list it as a dependency, or the first language stays.
8. On the server, return `apiError("CODE")` from `@shared/i18n/serverMessages`, so the message follows the reader.

A new page in a new module needs a new catalog: copy a small one, for example `client/src/i18n/catalog/factory-access-recovery.ts`.

## Checks

| Command | What it checks | Where it runs |
| --- | --- | --- |
| `npm run audit:i18n-coverage` | Every catalog key has a real Arabic and French translation with the same placeholders, and no client source shows English-only text. No baseline: the count is zero. | Pull request, push gate |
| `npm run audit:i18n-terminology` | One Arabic and one French term for each English source. | Pull request, push gate |
| `node scripts/audit-i18n.mjs` | Older count of untranslated text, server included. It may only go down. | Pull request |
| `npm run audit:i18n-rendered` | Opens every page and tab in Arabic and French and lists what still reads in English. | By hand, against a local test server |

The coverage check reads text between tags, labels and titles in props or objects, messages, conditions, lists, fallback
words (`name ?? "Unknown"`) and dates with English month names. It cannot see text built in an unusual way or sent by
the server, so run the rendered audit after a large screen change.

## When the check reports a text that must not change

`scripts/i18n-same-in-translation.json` holds the reviewed exceptions:

- `ar` and `fr`: English texts whose translation is the same, such as "Date" in French or "Excel".
- `keepAsWritten`: codes, column names an import reads, log lines and stored values, listed per file with a reason.

Do not list a normal word there. Translate it.
