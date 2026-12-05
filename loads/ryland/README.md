# Ryland's loads (fork only)

Load files for Ryland's own rifles, used as fixtures and acceptance tests for velocity comparison
against his chronograph. They are not load data: every charge must be checked against the powder and
bullet makers' published data.

Values marked as assumptions in each file's notes (case capacity, COAL, primer, rifle mass) are
placeholders until measured. Replace them before trusting any comparison.

| File | Rifle | Status |
|---|---|---|
| `bergara-hmr-pro-6.5-prc-143-eldx-h1000.json` | Bergara HMR Pro, 6.5 PRC, 26", 1:8", Lapua brass | capacity, COAL, primer and chrono reading not yet measured |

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
