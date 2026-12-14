# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this folder is

A local DuckDB database of public Dutch borehole data from NLOG (nlog.nl, run by TNO for the Dutch Ministry of Economic Affairs).
Source data and the database are gitignored. Started 2026-12-13. What NLOG offers and where: `docs/SOURCES.md`.

| Path | What |
| --- | --- |
| `thematische_data_boringen.zip` | Source download, release 2026-09-23. 56,704,710 bytes, sha256 `fd90d756df002a42a86306e49a5b704877f1e2104aeb6c9c6a984fab31070a4b` |
| `thematische_data_boringen/` | Unzipped source: 6 CSVs, 3 Dutch PDFs and an optional tab-separated copy. Untrusted download: read it, never run anything from it |
| `docs/pdf/` | Markdown of the 3 source PDFs (markitdown, then corrected against the rendered pages): Rock-Eval/vitrinite notes (two PDFs, same text) and the stratigraphy column descriptions |
| `build_nlog_db.sql` | Builds `nlog_boreholes.duckdb` from the CSVs (about 4 s) |
| `verify_nlog_db.sql` | Checks: geometry types, row counts, CRS cross-check, spot points, along-hole depths; check 6 fails the run (exit 1) if a sample lies outside its survey stations or a wellhead drifts > 5 m. Check 7 enforces date coverage. Check 8 verifies gas confidentiality flags |
| `nlog_boreholes.duckdb` | The database (about 49 MB). Generated; rebuild rather than hand-edit |
| `export_app_data.sql` | Writes the viewer's Parquet files and `counts.json` to `app/data/` (about 1 s, 21 MB). Reprojects and selects only |
| `app/` | 3D viewer: vanilla-JS single-page app (ArcGIS Maps SDK 5.2 + DuckDB-WASM). No build step |
| `tools/check_app.mjs` | Headless Chrome check of the viewer (Playwright 1.63.0 in `tools/node_modules`) |

Source URL: `https://www.nlog.nl/sites/default/files/2026-09/thematische_data_boringen.zip` (linked from https://www.nlog.nl/en/boreholes). A newer release will have a new date in the URL and in the CSV file names; `build_nlog_db.sql` uses `release_date()` for both the filename and the two-digit year cutoff.

## Commands

Use the DuckDB CLI (v2.0.1, Homebrew). There is no Python `duckdb` module in the workspace `python3`.

```sh
rm -f nlog_boreholes.duckdb && duckdb -no-agent nlog_boreholes.duckdb < build_nlog_db.sql   # rebuild
duckdb -no-agent -readonly nlog_boreholes.duckdb < verify_nlog_db.sql                     # verify
duckdb -no-agent -readonly nlog_boreholes.duckdb -c "select ..."                          # query
```

- `-no-agent` gives normal table output; without it the CLI switches to "agent mode" when `AI_AGENT` is set.
- `~/.duckdbrc` runs `LOAD spatial; LOAD h3; SET geometry_always_xy = true;` in every CLI session.
- `SET geometry_always_xy = true;` is required in DuckDB 2.0: without it `ST_Transform` raises an error. Any session that does not read `~/.duckdbrc` (Python, `-init`, other tools) must run it.

## Database design

Every table has a `geom` column of type `GEOMETRY('EPSG:32631')` (WGS 84 / UTM 31N). The CRS is part of the column type.

| Table | Source CSV | Lookup columns | `geom` |
| --- | --- | --- | --- |
| `deviation` | `nlog_dirstelsel` | `NITG_NR`, `AH_DEPTH` | Survey station: `X_SURFACE + DX`, `Y_SURFACE + DY` |
| `wellbore` | made from `deviation` | `NITG_NR` | Wellhead (surface point). One row per wellbore |
| `stratigraphy` | `nlog_stratstelsel` | `NITG_NR` | Top of unit; `geom_bottom` = bottom of unit |
| `porosity_permeability` | `nlog_poroperm` | `NITG_NR`, `DEPTH` | Interpolated on the well path at the sample depth; `TV_DEPTH_NAP` likewise |
| `rock_eval` | `nlog_rockeval` | `NITG_NR`, `TOP_DEPTH` | Interpolated on the well path at the sample depth; `TV_DEPTH_NAP` likewise |
| `vitrinite` | `nlog_vitriniet` | `NITG_NR`, `TOP_DEPTH` | Interpolated on the well path at the sample depth; `TV_DEPTH_NAP` likewise |
| `gas_composition` | `nlog_gascompos` | `UWI`, `UPPER_DEPTH` | Interpolated on the well path at the sample depth; `TV_DEPTH_NAP` likewise |

Only `wellbore.NITG_NR` uniquely identifies a row in the table above. The lookup columns can repeat in the other tables. This release has 25 repeated station pairs (identical XYZ), 3,387 repeated Rock-Eval well/depth pairs and 6,418 wells with multiple stratigraphic intervals. Keep the original rows. See [data interpretation](docs/DATA_NOTES.md).

Decisions, and why:
- **EPSG:32631, not RD or ED50.** The CSVs give each position in three CRSs: `*_UTM31_ED50` (EPSG:23031), `*_RD` (EPSG:28992), `*_UTM31_WGS84` (EPSG:32631). The WGS84 columns are used as-is, so nothing is reprojected. RD is defined only onshore; most wells are offshore. ED50 and RD columns stay as plain numbers.
- **`COORD_SYSTEM_CD`** is the CRS the survey was originally taken in (mostly RD). It is not the CRS of the coordinate columns; all three sets are already converted.
- **`NITG_NR` is the wellbore key** (6,596 unique). `UWI` is null for 31 wellbores. `gas_composition` has only `UWI`; `UWI` is unique per wellbore in `deviation`, so the join is safe.
- **Samples sit on the well path at their depth.** The four sample tables carry `TV_DEPTH_NAP` (true vertical depth below NAP, positive down) and `geom`, both from one interpolation in `build_nlog_db.sql` (temp table `pos`): two ASOF joins find the survey stations just above and below the sample's along-hole depth; XY and TV are linear in along-hole depth between them. Beyond the first or last station the well continues vertically. No stations: wellhead, TV = depth. No depth (gas only): wellhead, TV NULL; the export keeps z NULL and the viewer skips those rows and counts them (642 of 1,406 methane rows), rather than drawing them at the surface. Sample depths are along-hole: `verify_nlog_db.sql` check 5 (1,119 of 1,153 poroperm `TOP_STRAT` values match stratigraphy `TOP_AH`, none match TV). Before 2026-12-13 the nearest station above was used; 21–58 % of samples were > 50 m below it.
- **Depth is not in the geometry.** Points are 2D. Depths stay in their columns: `AH_*` = along-hole metres; `TV_*_NAP` = true vertical metres relative to NAP (Dutch vertical datum).
- **CSV parsing:** `delim=';'`, `decimal_separator=','`, `sample_size=-1` (full scan for types). Lines end CRLF. Dates are `dd-mm-yy`. `nlog_stratstelsel` is UTF-8; the rest is ASCII. Some text fields are Dutch.
- **Use the CSV for surveys.** The tab-separated file has two adjacent azimuth values in reverse order (records 364197–364198 including header). Keep the archive. For a fresh release in an empty source directory, extract only the CSVs and PDFs with `unzip -n thematische_data_boringen.zip '*.csv' '*.pdf' -d thematische_data_boringen`.

## Verified results (2026-12-14, release 2026-09-23)

`verify_nlog_db.sql` must give these numbers. A fresh build with the release-based date parser reproduced the native table counts and passed all checks. Check 6a covers all 271,214 samples. Of these, 266,709 lie between survey stations, 3,857 lie outside the station range and 648 lack depth. No sample with known depth lacked usable stations. All placement checks passed.

| Table | Rows | Rows with geom |
| --- | --- | --- |
| deviation | 1,320,052 | 1,319,547 |
| wellbore | 6,596 | 6,596 |
| stratigraphy | 111,651 | 111,492 |
| porosity_permeability | 219,667 | 219,667 |
| rock_eval | 45,840 | 45,840 |
| vitrinite | 4,280 | 4,280 |
| gas_composition | 1,427 | 1,427 |

- Check 8 verifies that all 1,427 gas records are marked N. Follow [the data notice](DATA_LICENSE.md) for confidentiality, attribution and exclusions.
- Check 7 verifies 1,490,563 non-null dates across seven fields. Parse dd-mm-yy explicitly as DATE using 1927–2026 for this release. Update the independent date and coverage assertions after validating a new release.
- Row counts equal the CSV line counts minus the header.
- CRS cross-check (wellheads reprojected to EPSG:32631, distance to `geom`): RD median 0.57 m, p99 2.78 m, max 3.2 m. ED50 median 1.12 m, p99 2.51 m, max 2.8 m.
- Spot points (lon lat): A05-01 3.5191 55.6810; AKM-01 5.9842 53.1223; L10-07 4.2515 53.3932.

Known gaps in the source, left as-is rather than guessed:
- 505 `deviation` rows (12 wellbores) have no DX/DY offsets, so `geom` is null.
- 2 `deviation` rows (well MS-BTR, `B58G0291`) have no `TV_DEPTH_NAP`; they are left out of the interpolation and the app, so MS-BTR has no drawn path.
- 159 `stratigraphy` rows have no coordinates.
- 648 `gas_composition` rows have no `UPPER_DEPTH`; they fall back to the wellhead.
- All sample rows matched a wellbore in `deviation` (0 orphans).

## 3D viewer (`app/`)

Use [operations and recovery](docs/OPERATIONS.md) for model, export, startup and test commands. See the [viewer guide](docs/TEXT_TO_SQL.md) for SQL semantics. A static server supports saved questions and manual SQL. Use one server on port 8765.

Needs internet: ArcGIS SDK from `https://js.arcgis.com/5.2/`, DuckDB-WASM from jsDelivr, OSM tiles, and the
NLOG GeoServer for the WFS layers. No API key, no sign-in.

Data flow: `nlog_boreholes.duckdb` → `export_app_data.sql` → `app/data/*.parquet` → `app/db.js` (DuckDB-WASM in
a worker: fetch, `registerFileBuffer`, `CREATE TABLE … AS SELECT * FROM read_parquet`, then
`enable_external_access=false` + `lock_configuration=true`) → `app/app.js` (rows → client-side ArcGIS
FeatureLayers in a SceneView; the GPU draws them).

- **Files:** `index.html` (scene, layer list, legend, slice, panel), `app.js` (layers, SQL panel, controls),
  `db.js` (DuckDB-WASM), `style.css`. Plain ES modules; edit and reload.
- **Pins:** DuckDB-WASM `@1.33.1-dev57.0` (jsDelivr `latest` is a dev tag); ArcGIS SDK `5.2`.
- **Parquet rules** (in `export_app_data.sql`): no GEOMETRY (DuckDB-WASM cannot open a DuckDB 2.0 file and
  loads no spatial extension); lon/lat EPSG:4326; `z` = −TV below NAP in metres (positive up), the value the
  app draws (`tv_bottom`, `max_tv` stay positive down). BIGINT columns are allowed: `db.js` converts BigInt to
  Number for every result, the single place that does it.
- **Sample depth:** `ah` is along-hole metres; `z` and lon/lat come from the database interpolation (see Database design). Test: every bracketed poroperm sample lies between its two stations, 0.0 m from an independent recomputation.
- **Scene:** global scene (a local scene on a Web Mercator basemap stretches horizontal metres about 1.7×
  here). Ground has no elevation layer (NAP ≈ sea level) and is see-through, with underground navigation.
  OSM tiles (light) and Esri's public Dark Gray Canvas tile service (dark) need no API key.
- **Layers:** wellheads (6,596 points); well paths (6,342 polylines from the `path` table: wellbores with ≥ 2 stations that have a depth,
  thinned in the export to every 10th station plus first and last, 141,378 vertices); one "Query" layer for the SQL panel result; WFS layers from
  `https://www.gdngeoservices.nl/geoserver/nlog/ows` (fields, facilities on; licences off).
- **SQL panel:** summaries show up to 100 rows. Map results must have `lon`, `lat`, `z` (metres, up positive; use `0 AS z` for wellbore). Optional `value`
  (number → blue–yellow–red ramp, 5th–95th percentile) or `category` (text → top 16 colours). Capped at
  50,000 rows. Presets thin large tables with `oid % 5 = 0`.
- **Vertical exaggeration** multiplies z when layers are built (paths and query layer are rebuilt on change;
  reuse the query renderer without sorting values again). Default 5×; the UI shows the factor.
- **Slice:** ArcGIS `arcgis-slice` component (tilt enabled).
- **Theme:** Light/Dark selector in the panel. Starts from the system setting, then remembers the choice
  (`localStorage` key `nlog-theme`). Dark = `calcite-mode-dark` on `<body>` (ArcGIS widgets follow), panel CSS
  variables, Esri Dark Gray Canvas tiles (`services.arcgisonline.com`, keyless), a dark scene background with no
  atmosphere or stars (the see-through ground otherwise shows the light sky), and light well/wellhead colours.
  CARTO's dark tiles were tried and rejected: they now show an "API KEY REQUIRED" watermark.
- **Not tested by the check:** a real GPU (it uses SwiftShader), the slice tool, popups.
- **`window.__nlog`** exposes `ready`, `counts`, `layers` (features, `maximumNumberOfFeaturesExceeded`),
  `errors` for service failures and `queryError` for the latest query. A successful query clears the latter.

The [Chrome test](tools/check_app.mjs) checks all eight exports against independent release counts. It also covers all 30 saved questions, presets, map redraws, missing coordinates, query diagnostics, themes and phone layout. The [installation check](docs/OPERATIONS.md#test-the-installation) lists the optional English questions. Use `BLOCK_WFS=1` to simulate a GeoServer outage.

## Rules for this folder

- Follow [data reuse terms](DATA_LICENSE.md) and [third-party notices](THIRD_PARTY.md). Keep the NLOG and map credits visible.
- Keep downloads in their own folder and read them with `-I`/read-only tools; scripts stay at the folder root, outside the data folders.
- If you change the build, rerun `verify_nlog_db.sql` and update "Verified results" with the new numbers.
