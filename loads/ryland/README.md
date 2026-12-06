# Ryland's loads (fork only)

Load files for Ryland's own rifles, used as fixtures and acceptance tests for velocity comparison
against his chronograph. They are not load data: every charge must be checked against the powder and
bullet makers' published data.

Values marked as assumptions in each file's notes (case capacity, COAL, primer, rifle mass) are
placeholders until measured. Replace them before trusting any comparison.

| File | Rifle | Status |
|---|---|---|
| `bergara-hmr-pro-6.5-prc-143-eldx-h1000.json` | Bergara HMR Pro, 6.5 PRC, 26", 1:8", Lapua brass | capacity, COAL, primer and chrono reading not yet measured |
| `fierce-fury-6.5cm-143-eldx-n555.json` | Fierce Fury, 6.5 CM, 20", N555, 143 ELD-X, Peterson N150 fired (51.1 gr H2O), 2.800" | twist 1:8" assumed; carries the 2026-12-05 Garmin ladder as measurements |

Sweep a load over barrel lengths, optionally calibrated to a measured velocity at the file's own length:

```sh
node tools/ryland/barrel-sweep.ts loads/ryland/bergara-hmr-pro-6.5-prc-143-eldx-h1000.json --lengths 26,24,22
node tools/ryland/barrel-sweep.ts loads/ryland/bergara-hmr-pro-6.5-prc-143-eldx-h1000.json --calibrate 2850fps
```

## Chronograph data

Measured velocities from Ryland's Garmin Xero C1 Pro, one folder per range day, raw `.fit` files kept alongside CSVs.
Read each folder's `NOTES.md` first: it says which charges are confirmed and which are not.

| Folder | Contents |
|---|---|
| `chrono/2026-12-05/` | Fierce Fury 6.5 CM ladder 39.5-41.5 gr N555 (143 ELD-X, Peterson N150, −0.5 °C) and an HMR Pro 6.5 PRC string, 56.4 gr H1000 confirmed (13 shots, 2943.9 fps avg at 26"; file still named 54.2gr-UNCONFIRMED) |

## Private: makers' published tables

`private/` is git-ignored. It holds the rows of makers' published load tables for these loads (Hodgdon's
Reloading Data Center, read by hand for the two loads above), which are not ours to publish. Compare the
engine with them under the maker's own test conditions:

```sh
node tools/ryland/compare-published.ts loads/ryland/private/hodgdon-published.json
node tools/ryland/fit-published.ts loads/ryland/private/hodgdon-published.json --params Ba,k,a0,z1
node tools/ryland/fit-published.ts loads/ryland/private/hodgdon-published.json --engine r1 --covolume --params Ba,k,alpha
```

The fitter is exploratory: on 2026-11-27 no coefficients of GRT's burn model reproduced both published charges (see
`docs/PROGRESS.md`), so no fitted model is used. Velocity comparison only; the engine's pressure stays untrusted.

Many rows at once, read by hand into `private/raw/` (one Hodgdon result page per file), parsed and fitted per powder with
half the rows held out:

```sh
node tools/ryland/parse-hodgdon.ts loads/ryland/private/raw loads/ryland/private/hodgdon-rows.json
node tools/ryland/fit-powder.ts loads/ryland/private/hodgdon-rows.json H4350 --engine r1 --params Ba,alpha --jacketed
node tools/ryland/fit-powder.ts loads/ryland/private/hodgdon-rows.json H4350 --engine r1 --params Ba,alpha,psMono
```

`psMono` and `psJacketed` fit an initial pressure per bullet construction class (`tools/ryland/bullet-class.ts`).

`tools/ryland/hodgdon-components.ts` maps Hodgdon's cartridge names and bullet abbreviations to the catalogue; a row
without a confident match is skipped, never guessed.

### Powders without published pressures (Vihtavuori)

Vihtavuori prints no pressures, but sets its maximum loads by piezo measurement against the lower of the CIP and SAAMI
limits (`tools/ryland/pressure-limit.ts`). `fit-velocity-limit.ts` fits a powder to published velocities plus that
one fact: an uncompressed maximum (no C or F flag) should simulate within a band of the limit (`--band`, default
0.90 to 1.00, an assumption). Run on Hodgdon's rows, it is the method check: their measured pressures are scored,
never fitted.

```sh
pdftotext -layout Vihtavuori_Reloading_Guide_2026_FRA-web.pdf loads/ryland/private/raw/vihtavuori-guide-2026-fra.txt
node tools/ryland/parse-vihtavuori.ts loads/ryland/private/raw/vihtavuori-guide-2026-fra.txt loads/ryland/private/vihtavuori-rows.json
node tools/ryland/fit-velocity-limit.ts vihtavuori loads/ryland/private/vihtavuori-rows.json N555 --engine grt --params Ba,k,a0 \
  --cartridges "6.5 Creedmoor,.260 Rem.,6.5 x 47 Lapua,6 mm Creedmoor,.243 Win.,.22 Creedmoor,6.5 - 284 Norma,.284 Win." \
  --check loads/ryland/fierce-fury-6.5cm-143-eldx-n555.json
node tools/ryland/fit-velocity-limit.ts hodgdon loads/ryland/private/hodgdon-rows.json H4350 --engine grt --params Ba,k,a0
```

`tools/ryland/vihtavuori-components.ts` maps the guide's cartridge headings and bullets to the catalogue on the same
rule: a confident match or none. Results as of 2026-12-06 are in `docs/PROGRESS.md`.

## Fitted powders for the app

`fitted/` holds powder models fitted here, as component files in the data repository's JSON format, each with how it
was made in its provenance. Import one in the app from a powder picker (**Import GRT or JSON files**); it is listed as
yours, named `… (fork fit <date>)` so it can't be taken for the maker's model. Remake one with `--write`:

```sh
node tools/ryland/fit-velocity-limit.ts vihtavuori loads/ryland/private/vihtavuori-rows.json N555 --engine grt --params Ba,k,a0 \
  --cartridges "6.5 Creedmoor,.260 Rem.,6.5 x 47 Lapua,6 mm Creedmoor,.243 Win.,.22 Creedmoor,6.5 - 284 Norma,.284 Win." \
  --write loads/ryland/fitted/vihtavuori-n555-fork-fit.json
```

| File | Model | Checked against |
|---|---|---|
| `fitted/vihtavuori-n555-fork-fit.json` | N555, GRT Traditional, Ba 0.4795, k 1.199, a0 2.999 (a0 at its range's edge) | Vihtavuori's held-out rows (velocity RMS 3.2 %); the Fury ladder, never fitted, within 0 to 1.1 %. No measured pressure: the same method on H4350 left about 10 % RMS error against Hodgdon's measured pressures. |
