# Reading the NLOG measurements

Source: NLOG.NL (TNO – Geological Survey of the Netherlands). These notes compare the three source PDFs in [two converted documents](pdf/) with the 2026-09-23 release. The original Dutch text remains unchanged.

## What a well count means

The [stratigraphy description](pdf/stratstelsel_beschrijving.md) distinguishes a named trajectory (`WELLBORE`), its connected system (`STELSEL`) and the borehole supplying the data (`DATA_SOURCE`). One trajectory can use more than one source. The 111,438 exported intervals cover 6,502 distinct NITG numbers and 4,957 system names. The viewer counts wellbores by `nitg_nr`. A count of connected systems requires the native table.

The browser counts only stations with coordinates and vertical depth. Seven wells have no usable stations. Their `n_stations` is zero. Their `max_ah` and `max_tv` remain NULL. A filter for fewer than 20 usable stations includes 1,463 wells. The native table counts every recorded station.

## Methane units

The preset retains the source unit in each popup. Its colour scale shows the reported numbers without conversion. For comparisons, filter by one unit or group by `unit`. The source does not specify the measurement basis for the plain percent sign.

| Unit | Readings | Mapped | Missing depth |
| --- | ---: | ---: | ---: |
| mol% | 780 | 616 | 164 |
| vol% | 110 | 92 | 18 |
| % | 516 | 56 | 460 |

```sql
SELECT unit, count(methane) AS readings, avg(methane) AS mean_methane
FROM gas WHERE methane IS NOT NULL GROUP BY unit;
```

## Depth and thickness

Along-hole metres follow the trajectory from its depth reference. Vertical depths use NAP onshore and mean sea level offshore according to the stratigraphy PDF. The viewer uses a common zero plane without a datum correction. Top and bottom positions are the intersections with the well path. Last update describes a record change. The CSV supplies dates without time of day.

| Question | Expression in the viewer |
| --- | --- |
| How deep is the top? | `-z` |
| How thick is the interval vertically? | `tv_bottom + z` |
| How far did the drill travel through it? | `bottom_ah - top_ah` |
| Which top is shallowest? | `max(z)` within the well and unit |
| Which sample is deepest? | `min(z)` within the well |

The native `TV_THICKNESS` and the difference of the two vertical depths agree within 1 cm across the exported intervals. At centimetre precision, 22,412 differ by 1 cm. Use the source field for exact reported thickness.

**Incomplete intervals matter.** A TD flag means drilling stopped before the unit was fully penetrated. Among exported intervals, 6,710 include TD, sometimes combined with other codes. Of the 2,608 Chalk intervals with reported thickness over 300 m, 103 include TD. Their recorded thickness describes only the penetrated section. The following check needs the native database because the viewer omits anomaly codes.

```sql
SELECT count(*) AS intervals,
       count(*) FILTER (WHERE anomaly_cd LIKE '%TD%') AS incomplete
FROM stratigraphy
WHERE geom IS NOT NULL AND geom_bottom IS NOT NULL
  AND strat_unit_cd LIKE 'CK%' AND tv_thickness > 300;
```

## Rock-Eval and vitrinite

The [laboratory notes](pdf/rock-eval_vitrinietreflectie_toelichting.md) explain the measures and their quality limits. Filter by parameter before aggregating values. One sample can have many parameters and repeated measurements.

- **Rock-Eval quality.** TNO flags measurements with total organic carbon (TOC) below 0.5% as unreliable. Of 4,408 TOC readings, 1,012 fall below the threshold across 792 samples. The preset retains all readings. The remaining 3,396 pass this one screen. A low S2 peak also makes Tmax unreliable. The PDF gives no numeric S2 cutoff.
- **Paired measurements.** S1 describes free hydrocarbons, S2 thermally generated hydrocarbons and S3 CO₂ from pyrolysis. The hydrogen index uses 100 × S2 / TOC and the oxygen index uses 100 × S3 / TOC. Prefer the recorded indices. For recomputation in the native table match on NITG number, sample number and measurement number, filter each parameter, and guard against zero TOC. In this release 294 well/depth pairs contain multiple sample numbers. The browser omits those measurement identifiers.
- **Reflectance.** Random mean (%Rr), maximum mean (%Rmax), standard deviations and measurement counts are separate records. The preset uses the 1,533 random means. The native quality code describes identification, particle size and surface effects. The highest grade is `000`. None of the 4,280 rows carries it, and 4,106 labels are missing. Treat missing quality as unknown.

This viewer query maps only TOC readings meeting the stated threshold.

```sql
SELECT wellbore, ah, measurement_date, value, lon, lat, z
FROM rock_eval
WHERE parameter = 'totaal organisch koolstof [%]' AND value >= 0.5;
```
