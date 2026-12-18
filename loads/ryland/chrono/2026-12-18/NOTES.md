# Chronograph data: 2026-12-18 range session (Brooks)

Source: Ryland's **Garmin Xero C1 Pro**, CSV exports from Garmin's phone app (iCloud Downloads), kept untouched in `raw/`. The rest of this folder is derived from them. Range: Brooks, facing about west (as on 2026-12-08; the place is assumed, not stated for this session).

## What's here

| File | Session note | Meaning |
|---|---|---|
| `fury-6.5cm-40.0gr-foulers.csv` | "Fowlers" | 2 fouling shots before the string; charge not noted, assumed 40.0 gr |
| `fury-6.5cm-40.0gr.csv` | "Cm shot string" | The 40.0 gr confirmation, 15 shots |
| `hmr-pro-6.5prc-143eldx.csv` | "Prc shot string" | 10 shots, 143 ELD-X assumed from the device setting; charge not noted |
| `hmr-pro-6.5prc-berger.csv` | "Prc Berger bullets" | 3 shots; bullet weight and charge not noted, and the device was still set to 143 gr, so its energies are off if the Berger isn't 143 gr |
| `all-shots.csv` | | All 30 shots, with time in UTC (Alberta time is UTC−6 in winter) |

## Summary

SD here divides by n − 1, as Gordon's Legacy does; the Garmin app's own figure divides by n (8.7 for the Fury string).

| Rifle | String | n | Avg fps | ES | SD |
|---|---|---|---|---|---|
| Fierce Fury 6.5 CM, 20" | foulers | 2 | 2495.7 | 1.0 | 0.7 |
| | **40.0 gr confirmation** | 15 | **2486.8** | 35.3 | **9.0** |
| | same, without shot 7 (2466.8) | 14 | 2488.2 | 23.8 | 7.3 |
| Bergara HMR Pro 6.5 PRC, 26" | 143 ELD-X | 10 | 2979.8 | 34.0 | 13.0 |
| | Berger | 3 | 2950.9 | 16.1 | 9.0 |

The Fury string was fired in two parts: shots 1–7 from 9:47 to 9:55 (2483.9 fps, SD 10.6) and shots 8–15 from 10:03 to 10:10 (2489.3 fps, SD 7.0). Shot 7, 20 fps under the average, carries much of the spread. Media lodged in flash holes was found while these rounds were being primed (walnut, 2026-12-17); whether shot 7 was one of those cases is not known.

## Conditions

- **Measured, 10:14 AM** (WeatherFlow Tempest WEATHERmeter in Hornady 4DOF, screenshot; between the Fury string and the PRC string): air **5.1 °C**, station pressure 27.00 inHg (914 hPa), RH 56 %, dew point −3.0 °C, density altitude 2,386 ft. Wind read 0.0 mph at 247° at that instant: one snapshot, possibly a lull or the meter not held into the wind; it is not an average over the strings.
- **Wind during the shooting: 10 to 12 mph (16 to 19 km/h)**, Ryland's reading from the WEATHERmeter (2026-12-18). Direction not given; if it was the meter's 247°, that is about 23° off the line of fire at this west-facing range, so roughly 4 to 5 mph across: about 0.2 to 0.3" of drift at 100 yd. The forecast model's 21 to 31 km/h, gusts to 51, overstated it.
- **Group (Fury, 40.0 gr):** one 3-shot group at 100 yd, the only one shot on paper; the rest of the session was steel at 300 yd, which Ryland says went really well (no photo). **0.67" by calipers** (Ryland), strung horizontally with almost no vertical; from the phone photo about 0.8" ±0.1". Each hole's centre from the point of aim (Ryland): **0.4", 0.1" and 0.25"**, average 0.25" from the aim (sides not given; for a 0.67" horizontal spread, the 0.4" and 0.25" holes would be on opposite sides).
- **Pressure signs (Fury, 2026-12-18 cases): none** (Ryland).
- **Not recorded yet:** ammo temperature.
- Open-Meteo's forecast model for Brooks, 9 to 11 AM (not a station): **about 5 to 6 °C**, wind 21 to 31 km/h from SW (224 to 234°), gusts 37 to 51 km/h. That is warmer and windier than the forecast of the evening before (1 °C, 8 to 18 km/h). At a west-facing range, a 234° wind is about 36° off the line of fire: roughly 60 % of it across.

## Against the earlier 40.0 gr strings

| Date | Temp | Shots | Avg fps | SD |
|---|---|---|---|---|
| 2026-12-05 (Ladder 1, new brass) | −0.5 °C | 5 | 2432.9 | 3.6 |
| 2026-12-08 (Ladder 2, Brooks) | 3.7 °C | 5 | 2472.8 | 9.6 |
| 2026-12-18 (confirmation, Brooks) | 5.1 °C air | 15 | 2486.8 | 9.0 |

- 14 fps faster than 2026-12-08. The 1.4 °C warmer day (air, measured; ammo not) explains about 2 to 3 fps of that, by the model's generic temperature sensitivity. The velocity keeps climbing from session to session, which fits a barrel still speeding up (not proven).
- The plan's guide was to drop to 39.5 gr at an average more than about 20 fps above 2,473 fps at a similar temperature. +14 is inside that, but the trend is up.
- The plan's velocity ceiling was about 2,470 fps (Vihtavuori's maximum moved to a 20" barrel). 40.0 gr now runs about 17 fps past it at 5 °C. A hot day adds more.

## PRC strings

The 143 ELD-X string (2979.8 fps, SD 13.0, ES 34) is much tighter than the old rounds of 2026-12-05 (2943.9, SD 24.4, ES 91) and 2026-12-08 (2926.6, SD 17.9, ES 60), and about 35 to 55 fps faster. Presumably from the newly loaded batch (dialled-in scale, seated about 0.027" deeper to match the old rounds' ogive reading); the charge and the batch are not confirmed. Do not use it to calibrate until the charge is known.

**Reminder:** these are measurements, not load data. Every charge must still be checked against the makers' published data and the cases checked for pressure signs; the engine's pressure stays untrusted.
