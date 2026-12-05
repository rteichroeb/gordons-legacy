# Chronograph data: 2026-12-05 range session

Source: Ryland's **Garmin Xero C1 Pro**, firmware 3.32. The raw `.fit` files were copied straight off the chronograph's USB drive, from `Garmin/Shot_Sessions/`, and are kept in `raw/`. Everything else in this folder was derived from them.

Read this before using the data. Some values are confirmed and some are not.

## What's here

| File | Meaning |
|---|---|
| `all-shots.csv` | All 40 shots, one row each: date, source file, rifle, charge, bullet, shot #, fps, m/s |
| `fury-6.5cm-<charge>gr.csv` | One file per session, with columns `Shot, Velocity (fps), Velocity (m/s)`. The app's chronograph CSV import (`packages/app/src/measurements/chronograph-csv.ts`) can read these |
| `hmr-pro-6.5prc-54.2gr-UNCONFIRMED.csv` | PRC session. The charge is not confirmed (see below) |
| `raw/*.fit` | Untouched originals. The file names are the device's local start time (America/Edmonton) |

## Summary

| Rifle | Charge (gr) | n | Avg fps | ES | SD | Status |
|---|---|---|---|---|---|---|
| Fierce Fury 6.5 CM, 20", 1:8 (assumed) | 39.5 | 2 | 2392.7 | 3.2 | 2.3 | confirmed. Only 2 shots registered |
| | 40.0 | 5 | 2432.9 | 7.0 | 3.6 | confirmed |
| | 40.5 | 5 | 2461.4 | 10.1 | 4.5 | confirmed |
| | 40.7 | 5 | 2482.7 | 17.9 | 7.6 | confirmed. One shot was a bad trigger pull (on paper; not identified in the velocity data) |
| | 41.0 | 5 | 2500.0 | 33.7 | 14.3 | confirmed. Possible scale problem (see below) |
| | 41.5 | 5 | 2536.6 | 29.2 | 12.2 | confirmed |
| Bergara HMR Pro 6.5 PRC, 26" | 54.2 (?) | 13 | 2943.9 | 90.8 | 24.4 | **UNCONFIRMED** |

How the charges were matched to sessions: Ryland's handwritten range notes and his target sheet confirm the Fury charges, in session order. All sessions are tagged with a 143 gr bullet on the device. The Fury bullet is the 143 gr Hornady ELD-X.

## Unknowns. Do not fill these in by guessing

- **Fury powder: Vihtavuori N555** (Ryland, in chat, when the ladder was planned). The ladder is the one in his 6.5 Creedmoor Workup Plan doc, with 40.7 gr added at the range.
- Fury details:
  - Brass: Peterson LRP, lot N150 (new, first firing). Maker's average capacity 50.9 gr H2O new.
  - COAL: 2.800" target. Not measured per round.
  - Primer: unknown.
  - Twist: 1:8 assumed, not measured.
- **The PRC session: confirmed 56.4 gr H1000 under the 143 ELD-X** (Ryland, 2026-12-05), not the 54.2 gr in the file name. It grouped under 1 MOA at 300 yards. The 13 shots still have ES 91 and SD 24, so check them for fouling or cold-bore shots before using the average to calibrate.
  - With 13 shots, ES 91 and SD 24, it may mix loads or include fouling and cold-bore shots.
  - **Do not use it to calibrate** the barrel-length sweep until Ryland confirms all 13 were that one load.
  - If he does confirm, 2943.9 fps at 26" is the measured velocity for `--calibrate`.
- Temperature: **−0.5 °C** (Ryland, 2026-12-05). Altitude not recorded; the range is near Strathmore, AB, about 1,000 m elevation.

## Comparison with the simulator (2026-12-05)

GRT Traditional, N555 catalogue model, Peterson 50.9 gr case, 2.800" COL, 20" barrel, offset-corrected to Vihtavuori's
published velocities, powder at −0.5 °C:

| Charge (gr) | Garmin (fps) | Expected (fps) | Difference |
|---|---|---|---|
| 39.5 | 2392.7 | 2409 | −17 (2 shots) |
| 40.0 | 2432.9 | 2439 | −6 |
| 40.5 | 2461.4 | 2469 | −8 |
| 40.7 | 2482.7 | 2482 | +1 |
| 41.0 | 2500.0 | 2500 | 0 |
| 41.5 | 2536.6 | 2531 | +6 |

Measured slope about 71 fps/gr; simulated about 61. The plan's velocity ceiling was about 2,470 fps (Vihtavuori's
maximum moved to a 20" barrel): 40.5 gr stayed under it, 40.7 gr and up ran past it. The model expects about 30 fps
more at 30 °C, with GRT's generic temperature sensitivity, not N555's own.

## Observation: suspected charge-weighing problem at 41.0 gr

Sorted, the 41.0 velocities fall into two pairs and a middle shot:

| Group | fps |
|---|---|
| Low pair | 2483.2, 2489.1 |
| Middle | 2499.2 |
| High pair | 2511.6, 2516.9 |

The gap between the pairs is about 28 fps. At this ladder's slope of about 70 fps/gr, that's roughly **0.4 gr of charge difference**. 40.7 shows a milder split (2475–2479 vs 2488–2493).

Ryland's lab balance (a generic MT-series 0.001 g strain-gauge unit) is known to "hold" its reading during slow trickling. See `~/code/auto-trickler/HANDOFF.md`. This is a hypothesis, not proven. With n = 5, the clusters could be noise or come from other causes (neck tension, seating, primers).

Planned retest:
- 41.0 gr with **each charge weighed and recorded per numbered case**, shot in order.
- Then regress velocity against measured charge.
- If the slope matches the ladder's (~70 fps/gr) and the residual ES falls to about 10 fps, the scale explanation is confirmed.

Optionally, pull any leftover 41.0 or 41.5 rounds and weigh their charges.

## Suggested use (Ryland to confirm priorities)

1. Add a Fury load file (`loads/ryland/fierce-fury-6.5cm-143-eldx-<powder>.json`) once the powder is known. Use this ladder as its velocity-versus-charge acceptance data, with velocity comparison only.
2. Check the engine's predicted velocity slope (fps/gr) for that powder against the measured ~57–106 fps/gr per step, which averages about 70 fps/gr over 39.5–41.5.
3. If the app's chronograph importer does not read the Xero `.fit` files directly, consider a FIT importer. The decoding Ryland's data uses is below.

## Xero C1 Pro FIT decoding (empirical, verified against the device's displayed values)

Garmin product id is 4053, file type is 54. The shot data is in undocumented messages:

**Message 387** is the session summary:

| Field | Meaning | Unit |
|---|---|---|
| 253 | timestamp | Garmin epoch |
| 0 | min speed | mm/s |
| 1 | max speed | mm/s |
| 2 | average speed | mm/s |
| 3 | shot count | |
| 5 | projectile weight | grains × 10 (1430 = 143.0 gr) |
| 6 | SD | mm/s |
| 4 | unknown (always 1) | |

**Message 388** is one shot:

| Field | Meaning | Unit |
|---|---|---|
| 253 | timestamp | Garmin epoch |
| 0 | speed | mm/s |
| 1 | shot number | |

Example: 728806 mm/s = 728.806 m/s = **2391.1 fps**, which matches the device display.

The decoding was done with `fitparse` (Python). Any FIT SDK can read it if messages 387 and 388 are handled as generic messages.

**Reminder:** these are measurements, not load data. Every charge must still be checked against the powder and bullet makers' published data, and the engine's pressure stays untrusted.
