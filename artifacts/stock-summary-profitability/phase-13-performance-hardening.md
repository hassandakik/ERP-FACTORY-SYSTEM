# Phase 13 — Speed, long periods and edge cases

No accounting data was changed. No deployment, migration or merge.

## Speed

Measured on this machine, on a local copy of production data. The production server is different, so its times will differ.

| Report | Movements | Time | Longest pause for other users |
|---|---|---|---|
| All 11 companies, December 2026 | 29,876 | 2.6 s | — |
| Lubumbashi, December 2026 | 13,500 | 1.0 s | — |
| 7 ERP companies, December 2026 | 18,512 | 1.8 s | 0.26 s |
| 7 ERP companies, a full year | 108,206 | 4.9 s | 0.9 s |
| Lubumbashi, a full year | 73,714 | 3.3 s | — |

The local copy holds December only. The full year was made by repeating December's sales in a separate local test database, to about the number of sale lines that production has for 2026 (97,848 against 96,680). It tests speed and memory, not amounts. It also ran with 300 MB of memory for the program.

- The slowest single query takes 0.3 s for the full year; most of the time is exact decimal arithmetic. No index or migration is needed.
- Beirut Factory took half as long after the day of an invoice was worked out once per invoice instead of once per bale.
- The answer for all companies is 2.5 MB, or 225 KB as the browser receives it.
- A detail reads the report again so that it always agrees with it. A row of one company reads only that company.

## Defects found and corrected

- **An end date after today** made the report fail for ERP companies, while the factory counted on. The same happened when "today" of the user came before that of a company in another time zone. Each company now stops at its own today, and a note names that day.
- **A period that starts after today** also failed. Each company now says that the dates have not started, and shows no figures.
- **Companies with different currencies** gave only "could not be loaded". The page now gives the reason, in the user's language. All companies use US dollars today.
- In Arabic, "$" stood behind the net sales, and the star of "★ Beirut Factory★" moved away from its name.

## Checked

| Subject | How |
|---|---|
| Duplicates | A movement, opening row or closing row that is read twice stops the report with an error; tested in phases 4 to 6 |
| Permissions | A user without cost and profit rights, a company the user may not see, and a location of another company are refused, also in the detail |
| Edge cases | One day, a part of the month, dates after today, no location, no history yet |
| Languages | French and English for Lubumbashi, Arabic for Beirut Factory; also on a phone |

On a phone the report fits the screen, the main table scrolls inside its own frame, and movements and checks are shown as cards. In Arabic, tables run from left to right, as everywhere in the application.

## Still open

The report as a whole is **not fully verified**; phase 11 lists why. This phase changes nothing about that.
