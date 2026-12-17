# Chronograph data: 2026-12-08 range session

Source: Ryland's **Garmin Xero C1 Pro**. Unlike 2026-12-05, these come as CSV exports from Garmin's phone app (iCloud Downloads), one per session, kept untouched in `raw/`. The rest of this folder is derived from them. Ammo or air temperature: **3.7 °C**, written on the target sheet.

## What's here

| File | Meaning |
|---|---|
| `raw/Rifle_session_started_at_*.csv` | Garmin app exports. Per shot: speed (fps), energy, time of day. Each session's charge is in its `SESSION NOTE` row |
| `fury-6.5cm-<charge>gr.csv` | One file per Fury session, `Shot, Velocity (fps), Velocity (m/s)`, the same layout as 2026-12-05 |
| `hmr-pro-6.5prc-unlabelled.csv` | The 10:15 session. It has no note; 2,927 fps with a 143 gr bullet only fits the HMR Pro |
| `all-shots.csv` | All 29 shots, one row each, with the shot time in UTC |

## Summary

SD and ES are the Garmin app's own figures. Its SD divides by n; the app (Gordon's Legacy) divides by n − 1, so it shows a little more (for example 9.6 for 40.0 gr).

| Rifle | Charge (gr) | n | Avg fps | ES | SD | Group at 100 yd (estimate) |
|---|---|---|---|---|---|---|
| Fierce Fury 6.5 CM, 20" | 40.0 | 5 | 2472.8 | 25.3 | 8.6 | about 0.6" |
| | 40.4 | 5 | 2509.7 | 21.6 | 8.4 | about 0.65" |
| | 40.8 | 5 | 2530.6 | 12.7 | 4.9 | about 1.25" |
| | 41.2 | 5 | 2554.3 | 30.1 | 11.4 | about 1.0", left of the others |
| Bergara HMR Pro 6.5 PRC, 26" (inferred) | not noted | 9 | 2926.6 | 59.8 | 17.9 | not shot on paper |

Group sizes are estimated from phone photos of the two target sheets, centre to centre, scaled by the 1" grid and diamond; treat them as ±0.15". They are not measured. The sheets: "Load development - 6 charges" (40.4 gr in box 1, 41.2 gr in box 3, with "3.7 °C" on it) and "Confirmation / zero - 4 groups" (40.0 gr in box 1, 40.8 gr in box 2).

## Unknowns. Do not fill these in by guessing

- **Fury charges:** from each session's note in the Garmin app. They are Ryland's own steps (40.0, 40.4, 40.8, 41.2), not the plan's Ladder 2 (40.0, 40.3, 40.6, 40.8); 41.2 gr had been dropped from the plan as over Vihtavuori's maximum in the simulator. Whether each charge was weighed per numbered case is not recorded.
- **Brass:** Peterson lot N150, presumably once-fired from Ladder 1 (fired capacity 51.1 gr H2O, one case). Not confirmed.
- **Pressure signs:** none on any case (Ryland, 2026-12-17).
- **The PRC string:** no charge noted. Shot 7 (2,966.3 fps) carries most of the spread; without it, 8 shots average 2,921.6 fps, SD 12.5 (n − 1), ES 30.3. Likely the same old rounds as 2026-12-05 (56.4 gr H1000, loaded 1 to 2 years earlier, trickled before the scale was sorted out); not confirmed. Do not use it to calibrate.
- **Wind:** not measured (no wind meter yet). Open-Meteo's reanalysis (ERA5 archive, hourly, model grid, not a station) for 9 to 10 AM: Brooks 3.3 °C, 30 to 32 km/h from SW (217°), gusts 50 to 61 km/h; Strathmore 4.8 °C, 22 to 27 km/h from WSW (243 to 251°), gusts 36 to 46 km/h. The range was at **Brooks** (Ryland, 2026-12-17), about 760 m elevation, so the Brooks figures apply. The range faces about west (Ryland, "I think"), so the 217° wind came from front-left at about 53° off the line of fire: about 80 % of it across (roughly 24 km/h, gusts 40 to 49 km/h across) and 60 % head-on. At 100 yd that crosswind moves a 143 ELD-X at about 2,470 fps by roughly 0.5 to 0.6" per 16 km/h, so lull-to-gust changes alone could spread a group by most of an inch. Either way the groups were shot in strong, gusty wind. On 2026-12-05 (Ladder 1) the same source gives 10 to 15 km/h, gusts 16 to 24, at both places.
- **Shot times:** the CSV gives local clock times without a zone. They are stored in UTC as Alberta time, which is UTC−6 in winter now (the time-zone database gives America/Edmonton UTC−6 in December 2026; the Mac and the weather service agree). So the Garmin's own clock on 2026-12-05 (UTC−6) was right, not an hour off as that folder's notes say.

## Against Ladder 1 (2026-12-05, −0.5 °C)

| Charge (gr) | 2026-12-05 (fps) | 2026-12-08 (fps) |
|---|---|---|
| 40.0 | 2432.9 | 2472.8 |
| 40.4 / 40.5 | 2461.4 (40.5) | 2509.7 (40.4) |
| 40.7 / 40.8 | 2482.7 (40.7) | 2530.6 (40.8) |
| 41.0 / 41.2 | 2500.0 (41.0) | 2554.3 (41.2) |

- Same charge, about **40 fps faster** (40.0 gr: +40). The slope is about the same: 68 fps/gr over 40.0 to 41.2, against 71 on 2026-12-05.
- 4 °C warmer explains only about 4 to 5 fps: the model's generic temperature sensitivity gives about 1 fps per °C.
- Open causes, not tested: a new barrel speeding up, the scale (Ladder 1's 41.0 gr split already pointed to it), once-fired versus new brass.
- The plan's velocity ceiling was about 2,470 fps (Vihtavuori's maximum moved to a 20" barrel). 40.0 gr sits on it; 40.4 to 41.2 gr run 40 to 85 fps past it. By velocity, those charges look past Vihtavuori's maximum in this rifle and brass.

## Next (Ryland, 2026-12-17)

A 10- to 20-round confirmation at 40.0 gr, loaded exactly like Ladder 2; if it holds up (average near 2,473 fps at a similar temperature, SD under about 10, groups like 0.6", clean cases), that is his load. Drop to 39.5 gr at any pressure sign or an average more than about 20 fps higher. A warm-day string still to come before relying on it in summer. The plan doc has the table to fill in.

**Reminder:** these are measurements, not load data. Every charge must still be checked against Vihtavuori's published data and the cases checked for pressure signs; the engine's pressure stays untrusted.
