# NLOG borehole viewer

[Open the 3D viewer](https://mraad.github.io/nlog/) · [Source and data rights](DATA_LICENSE.md)

GitHub Pages runs 30 saved questions, eight presets and custom SQL in your browser. It downloads about 21 MB of [derived data](docs/PUBLICATION.md#github-pages). It uses external libraries, map tiles and NLOG layers. It has no model connection. The screenshot shows the [optional self-hosted translation service](docs/OPERATIONS.md#translation-control).

Explore 6,596 Dutch wellbores in a 3D map. Choose one of [30 saved questions](docs/TEXT_TO_SQL.md#run-a-saved-question), ask a new question in English or enter DuckDB SQL. The browser displays map features or a table of results.

<img src="docs/images/design-light.png" width="700" alt="NLOG borehole viewer with a map, the SQL editor and a gas sample summary">

[Source: NLOG.NL (TNO – Geological Survey of the Netherlands)](https://www.nlog.nl/en/boreholes). Map © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Powered by Esri.

## Data and software rights

The [MIT license](LICENSE) covers original project software and original accompanying documentation. The [data reuse notice](DATA_LICENSE.md) covers attribution, source documents, derived results and confidentiality. The [third-party inventory](THIRD_PARTY.md) covers maps, software and model files. This independent project has no official endorsement.

The viewer uses [thematic borehole data](https://www.nlog.nl/en/boreholes) released on **23 September 2026**. NLOG permits reuse and modification with source credit. Read the [Dutch disclaimer](https://www.nlog.nl/disclaimer) or its [English translation](https://www.nlog.nl/en/disclaimer). The Dutch version prevails. Keep the original credit with results you share.

The repository contains code, documentation, selected results and tests. Obtain the source archive directly from NLOG. Keep the raw data, native database, exported tables and model files outside Git.

## Rebuild the viewer

Use a clean project directory on macOS or Linux. The commands use a POSIX shell, curl, unzip, shasum, Python 3 and the [DuckDB CLI](https://duckdb.org/install/). The tested CLI is 2.0.1. The first build needs access to the spatial extension. The browser needs WebGL2 and internet access for the map SDK, DuckDB-WASM and layers. The 30 saved questions and SQL editor work without a model server.

1. Download the [pinned archive](https://www.nlog.nl/sites/default/files/2026-09/thematische_data_boringen.zip).

   ```sh
   curl -fL --output thematische_data_boringen.zip \
     https://www.nlog.nl/sites/default/files/2026-09/thematische_data_boringen.zip
   ```

2. Verify the SHA-256 digest.

   ```sh
   echo 'fd90d756df002a42a86306e49a5b704877f1e2104aeb6c9c6a984fab31070a4b  thematische_data_boringen.zip' | shasum -a 256 -c -
   ```

   Stop on any mismatch. A later release requires a new review of the terms, schema, dates, counts and confidentiality flags.

3. Extract the six CSV files into their own directory.

   ```sh
   unzip -n thematische_data_boringen.zip '*.csv' -d thematische_data_boringen
   ```

4. Build the database.

   ```sh
   duckdb -no-agent -bail nlog_boreholes.duckdb < build_nlog_db.sql
   ```

5. Verify the database.

   ```sh
   duckdb -no-agent -readonly nlog_boreholes.duckdb < verify_nlog_db.sql
   ```

   Stop on an error. Compare the printed counts with the [verified release](CLAUDE.md#verified-results-2026-12-14-release-2026-09-23). The checks cover 271,214 samples and 1,427 gas confidentiality flags.

6. Create the browser data directory.

   ```sh
   mkdir -p app/data
   ```

7. Export the eight tables and the manifest.

   ```sh
   duckdb -no-agent -readonly -bail nlog_boreholes.duckdb < export_app_data.sql
   ```

8. Serve only the viewer directory on loopback.

   ```sh
   python3 -m http.server 8765 --bind 127.0.0.1 --directory app
   ```

9. Open [the viewer](http://127.0.0.1:8765/).

10. Select **How many gas samples were collected since 2000?** under **Saved questions**.

    The answer is **7**. For free-form English questions, stop the static server with Ctrl+C. Follow the [translation service instructions](docs/OPERATIONS.md). Do not expose these local services to the internet.

## Guides

| Task | Guide |
| --- | --- |
| Prepare a source release | [Publication checks](docs/PUBLICATION.md) |
| Review the proposed desktop and phone layouts | [Design proposal](docs/DESIGN.md) |
| Ask a question or review generated SQL | [Viewer guide](docs/TEXT_TO_SQL.md) |
| Start the model and viewer, verify the installation or restore a service | [Operations](docs/OPERATIONS.md) |
| Build and verify the native database | [Database setup](CLAUDE.md#commands) |
| Interpret depth, stratigraphy and laboratory measurements | [Data notes](docs/DATA_NOTES.md) |
| Check source data and terms of use | [Sources](docs/SOURCES.md) |
| Compare Q8_0, BF16 and NVFP4 on GC1 | [Runtime tests](docs/LLAMA_CPP.md) |
| Compare model families and scoring rules | [Model tests](docs/BENCHMARK.md) |

## System layout

```mermaid
flowchart TD
    A[Native DuckDB file] -->|Export| B[Eight Parquet files]
    B -->|Rows| C[DuckDB-WASM in browser]
    B -->|Column names and types| D[Local MCP service]
    E[Viewer] -->|English question| D
    D -->|Prompt over SSH| F[GC1 GPU 2 · llama.cpp Q8_0]
    F -->|Generated SQL| D
    D -->|Parsed SQL| E
    E -->|Saved, manual or generated SQL| C
    C -->|Map points or summary| E
```

The viewer and the MCP service share local port 8765. The model uses an SSH tunnel on port 18103. Saved questions and manual SQL work without the model. The browser needs internet access for the viewer libraries and map services.

**Check the SQL before you use a result.** The viewer runs a translation immediately. A valid query can count the wrong wells. The [review examples](docs/TEXT_TO_SQL.md#review-the-sql) show two known errors.
