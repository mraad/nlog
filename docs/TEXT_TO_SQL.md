# Ask questions about NLOG boreholes

14 December 2026 · Data release 23 September 2026

Source: NLOG.NL (TNO – Geological Survey of the Netherlands).

[Start the services](OPERATIONS.md) · [Compare the runtimes](LLAMA_CPP.md) · [Read the data notes](DATA_NOTES.md)

Choose a saved question, enter SQL or ask a new question in English. The browser runs the SQL against the local NLOG data. The [public viewer](https://mraad.github.io/nlog/) supports saved questions and SQL. For new English questions, use the [local service](OPERATIONS.md#translation-control). Only **Translate and run** sends a question to the configured model.

## Run a saved question

1. Open [the viewer](http://127.0.0.1:8765/).
2. Wait for the well counts to appear.
3. Open **Saved questions**.
4. Select **What is the mean methane reading by unit?**

Map © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Powered by Esri.

The viewer immediately runs the saved SQL. The editor shows the query. The summary gives a separate mean for each unit. Your draft in **Ask in English** stays in place.

<img src="images/saved-questions.png" width="700" alt="Saved methane question with the editable SQL and a separate mean for each unit">

To change the query, edit the SQL. Select **Run query**. Your edits leave the [30 saved questions](../app/questions.js) unchanged.

| Topic | Questions | Example |
| --- | ---: | --- |
| Maps | 6 | Which other wells are within 25 km of A05-01? |
| Depth and geology | 6 | How many Chalk intervals exceed 300 m vertically? |
| Well locations | 6 | How far apart are AKM-01 and L10-07? |
| Dates and sampling | 6 | What is the median gas analysis delay in days? |
| Samples and well records | 6 | How many wells have all four sample types? |

Saved questions work without the model or MCP. The eight SQL presets still load the editor and wait for **Run query**.

## Map deep wells

1. Open [the viewer](http://127.0.0.1:8765/).
2. Open **Enable English translation** after the well counts appear.
3. Enter `Map wells deeper than 5000 metres TVD` in **Ask in English**.
4. Select **Translate and run**.
5. Check the SQL in **SQL query (DuckDB-WASM)**.
6. Check the row count below **Run query**.

<img src="images/map.png" width="700" alt="NLOG viewer with the deep well question, generated SQL and the 11-row result">

*Figure 1. The query returns 11 wellheads. The other visible wells belong to the background layers. Map © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Powered by Esri.*

The viewer runs the generated SQL immediately. This example uses maximum true vertical depth (TVD) below Normaal Amsterdams Peil (NAP), the Dutch vertical reference. The depth increases downwards. The query places each symbol at the wellhead. Its colour indicates the maximum depth.

```sql
SELECT wellbore, max_tv AS value, lon, lat, 0 AS z
FROM wellbore
WHERE max_tv > 5000;
```

## Count gas samples

1. Enter `How many gas samples were collected since 2000?` in **Ask in English**.
2. Select **Translate and run**.
3. Check that the result contains one row with the value **7**.

<img src="images/summary.png" width="700" alt="The SQL editor shows a filter on sampling_date. The summary below the editor shows seven samples.">

*Figure 2. The result has one row. The value in that row is the number of samples. Map © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Powered by Esri.*

```sql
SELECT count(*) AS samples
FROM gas
WHERE sampling_date >= DATE '2000-01-01';
```

The date filter includes 1 January 2000. It excludes samples with an unknown collection date. The analysis date describes a different event.

## Run SQL directly

1. Select **Custom SQL** in the query list.
2. Enter one query in the SQL editor.
3. Select **Run query**.

You can also edit generated SQL in this field. **Run query** uses the text in the editor. **Translate and run** replaces the SQL with a new translation.

| Required result | Columns | Viewer action |
| --- | --- | --- |
| Map | `lon`, `lat`, `z` | Draw rows that have all three coordinates. |
| Map with a numeric scale | Coordinates and `value` | Use a colour scale from the 5th to the 95th percentile. |
| Map with labels | Coordinates and `category` | Assign colours to the most frequent categories. |
| Summary | Omit the coordinate set | Show the first 100 rows as text. |

The viewer limits the result to 50,000 rows. The limit does not restrict the work that a join or an aggregation can require. A sample with no depth can contribute to a count even when the viewer cannot draw it.

## How the model gets the schema

The native file `nlog_boreholes.duckdb` contains typed geometry. The [export](../export_app_data.sql) creates eight Parquet files for the browser. The browser uses longitude and latitude in degrees for display. It uses `east_m` and `north_m` in EPSG:32631 for distances between wellheads. It has no spatial extension.

1. At startup, [the local server](../serve.py) loads the table list from `app/data/counts.json`.
2. [The prompt builder](../text_to_sql.py) reads each column name and type from the Parquet metadata.
3. The prompt builder adds rules for units, dates, joins and measurement labels.
4. The browser sends a question to the local MCP tool.
5. The tool sends the prompt and the question to GC1 through SSH.
6. The model returns SQL.
7. The tool parses one SELECT and its enclosing query. It rejects a truncated response or a second statement.
8. [DuckDB-WASM](../app/db.js) resolves the names and runs the query in the browser. The connection has external access disabled and configuration locked.
9. [The viewer](../app/app.js) selects the map or the summary from the result columns.

The parser checks SQL structure. A query can pass this check and answer a different question. Use the checks below before you use a result.

## Select the correct table

| Browser table | Rows | One row represents | Important fields |
| --- | ---: | --- | --- |
| `wellbore` | 6,596 | One wellhead | `nitg_nr`, `wellbore`, `east_m`, `north_m`, `max_tv`, `max_ah` |
| `station` | 1,319,545 | One usable survey station | `ah`, `z`, `last_updated` |
| `path` | 141,378 | One exported path vertex | `nitg_nr`, `lon`, `lat`, `z` |
| `stratigraphy` | 111,438 | One interval with usable positions | `unit_cd`, `z`, `tv_bottom` |
| `poroperm` | 219,667 | One sample record | `porosity`, `perm_h`, `lab_report_date` |
| `rock_eval` | 45,840 | One laboratory reading | `parameter`, `value`, `measurement_date` |
| `vitrinite` | 4,280 | One laboratory reading | `parameter`, `value`, `measurement_date` |
| `gas` | 1,427 | One gas record | `sampling_date`, `analysis_date`, `z` |

Use `nitg_nr` to join the browser tables. Use `wellbore` for a name such as A05-01. The native gas table uses `UWI`. The export resolves this key for the browser. The path export retains selected vertices for display. Use `station` for an analysis that needs all usable survey stations.

The browser counts usable stations. See [well counts and methane units](DATA_NOTES.md) for excluded stations, missing depths and measurement units.

## Review the SQL

### Apply both depth limits to one station

A station has an along-hole distance `ah` and a vertical coordinate `z`. Both use metres. The vertical coordinate increases upwards. A station below 3,500 m NAP has `z < -3500`.

```sql
SELECT count(DISTINCT nitg_nr) AS wells
FROM station
WHERE z < -3500 AND ah < 4000;
```

The expected result is **736 wells**. Both conditions apply to the same row. An intersection of two lists of wells can use different stations. That query returns 1,015 wells.

### Count wells after you count vertices

The following query counts wells with more than 100 stations and fewer than 20 exported vertices. A well with no vertices has a count of zero.

```sql
SELECT count(*) AS wells
FROM wellbore w
WHERE w.n_stations > 100
  AND (SELECT count(*) FROM path p WHERE p.nitg_nr = w.nitg_nr) < 20;
```

The expected result is **one row with the value 1,817**. A final `GROUP BY w.nitg_nr` can give 1,817 rows with one count per well. Check the shape of the result as well as the value.

### Check the measurement

Use `tv_bottom + z` for the vertical thickness of a stratigraphic interval. The top elevation is positive upwards. The bottom depth is positive downwards. Use the along-hole fields for distance along the well.

For Rock-Eval and vitrinite, filter by `parameter` before you calculate a mean. The same column can contain different measurements. The [PDF review](DATA_NOTES.md) explains the measurement names, the 0.5% TOC reliability threshold and the limits of the source data.

### Combine distance and date filters

This question asks for gas samples collected since 1980 within 25 km of AKM-01. The distance applies to the wellheads. The query uses projected coordinates in metres. It returns 25 records, including samples that can have an unknown depth.

```sql
SELECT count(*) AS samples
FROM gas g JOIN wellbore w USING (nitg_nr)
CROSS JOIN wellbore origin
WHERE origin.wellbore = 'AKM-01'
  AND (w.east_m - origin.east_m)^2 + (w.north_m - origin.north_m)^2 <= 25000^2
  AND g.sampling_date >= DATE '1980-01-01';
```

## Date coverage in the native database

The table gives date coverage before the export removes unusable positions.

| Browser table | DATE field | Non-null in source |
| --- | --- | ---: |
| station | last_updated | 1,320,052 |
| stratigraphy | last_updated | 111,651 |
| poroperm | lab_report_date | 27,176 |
| rock_eval | measurement_date | 30,086 |
| vitrinite | measurement_date | 294 |
| gas | sampling_date | 725 |
| gas | analysis_date | 579 |

Station and stratigraphy exports require usable positions. Update times describe metadata. There is no drilling date in this release. A missing sample date stays NULL. Counts by year cover dated records only.

## Model selection

The [runtime comparison](LLAMA_CPP.md) explains the move to Q8_0. The [operations guide](OPERATIONS.md) gives the file checksums, server settings and recovery steps.

- [DuckDB-NSQL](https://github.com/NumbersStationAI/DuckDB-NSQL) is a useful 7B specialist baseline. Its synthetic examples target DuckDB 0.9.2 and its scope includes database management. This viewer needs read-only queries against a small schema and has no spatial extension in the browser.
- [UniQL, June 2026](https://arxiv.org/abs/2606.08018) compares equivalent questions across 16 dialects and finds substantial differences. We test in the actual WASM engine and check results, since a syntactically valid query can use the wrong key or depth.
- [Beskorovainyi, revised October 2026](https://arxiv.org/abs/2606.29733v2) reports 42.6%, 52.0% and 54.9% execution accuracy for 16-bit Qwen2.5-Coder 7B, 14B and 32B on BIRD development data. Correction using execution feedback helped more consistently than schema retrieval. Those numbers do not predict accuracy on NLOG or this quantization. The eight tables fit in one prompt.
- [LuthorSQL, November 2026](https://arxiv.org/abs/2611.17780) reports 68.03% on BIRD's hidden test set and transfer to DuckDB within 3.1 percentage points of SQLite. It uses a specialized plan compiler and validator that can execute up to 32 candidates. Qwen works with the installed runtime and leaves execution in the browser. The papers use different splits and protocols.

See the [50-question Qwen2.5, Qwen3.8 and Qwen4 comparison](BENCHMARK.md) for measured execution accuracy, latency and GPU use.
