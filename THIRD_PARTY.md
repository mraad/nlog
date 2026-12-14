# Third-party content and software

This inventory separates the original [MIT-licensed software](LICENSE) from [NLOG information](DATA_LICENSE.md), map services, model files and external packages. It applies to the source distribution. No dependency binaries are bundled. Use the actual dependency versions and their complete upstream notices if you distribute a built application, offline copy, container or model package.

## Maps and screenshots

**Source: NLOG.NL (TNO – Geological Survey of the Netherlands).** Map © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Powered by [Esri](https://www.esri.com/).

| Component | How the viewer uses it | Conditions to check |
| --- | --- | --- |
| [ArcGIS Maps SDK for JavaScript](https://developers.arcgis.com/javascript/latest/licensing/) | The page loads the SDK from the Esri CDN and uses its 3D scene and widgets. | Keep the SDK attribution visible. Review [Esri and data attribution](https://developers.arcgis.com/javascript/latest/attribution/) and the terms for your organization and deployment. |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | The light theme requests standard map tiles. The public guide shows this theme. | The map data uses ODbL 1.0. Preserve the visible contributor credit and copyright link. Follow the [attribution guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines) for interactive maps and images. |
| [OSM standard tile service](https://operations.osmfoundation.org/policies/tiles/) | The browser fetches tiles over HTTPS for the visible view. | Respect cache headers and normal web identification. Do not suppress the referrer, prefetch regions or bulk-download tiles. Review capacity before a public deployment. Arrange other hosting if traffic or offline access requires it. |
| [Esri World Dark Gray Base](https://services.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Base/MapServer) | The dark theme loads the live hosted basemap. | Service credits include Esri, HERE, Garmin, © OpenStreetMap contributors and the GIS user community. Retain service attribution. Check the current service terms before hosting. |
| [NLOG WFS](https://www.gdngeoservices.nl/geoserver/nlog/ows?service=WFS&request=GetCapabilities&version=2.0.0) | The scene requests fields, facilities and licences from the Dutch Geological Survey. | Follow the [Dutch NLOG terms](https://www.nlog.nl/disclaimer). Do not treat a working endpoint as a service guarantee. |

The screenshots prepared for publication use the light OpenStreetMap basemap with the ArcGIS renderer. Keep credits on or near the images, including in presentations and copies. The software license does not grant rights to the underlying maps. The original phone comparison shows the interface during startup.

A separate rule applies to imagery from ArcGIS Online. The [Esri static map terms](https://doc.esri.com/en/arcgis-online/latest/reference/static-maps.html) list permitted settings and require prior permission for other uses. Dark basemap screenshots remain local. Check the intended use with Esri before adding them to a public distribution. Retain Esri and licensor credits for approved uses.

## Software and model inventory

| Project | Role | Upstream license or terms |
| --- | --- | --- |
| [DuckDB](https://github.com/duckdb/duckdb) | Native CLI, spatial processing and Python SQL parsing | MIT for DuckDB core. Review separately packaged extensions before redistribution. |
| [DuckDB-WASM](https://github.com/duckdb/duckdb-wasm) | Browser SQL engine loaded through jsDelivr | MIT |
| [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk) | Optional local translation tool | MIT |
| [HTTPX](https://github.com/encode/httpx) | Inference requests | BSD-3-Clause |
| [Starlette](https://github.com/Kludex/starlette) and [Uvicorn](https://github.com/Kludex/uvicorn) | Local file and MCP service | BSD-3-Clause |
| [Playwright](https://github.com/microsoft/playwright) | Browser checks with a separately installed Chrome | Apache-2.0 |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) | Remote inference runtime | MIT |
| [Qwen3.8-27B](https://huggingface.co/Qwen/Qwen3.8-27B) and [GGUF conversion](https://huggingface.co/ggml-org/Qwen3.8-27B-GGUF/tree/04022f64f79dd60cc01a1916a0021683f6bf5a06) | Optional remote weights | Model cards identify Apache-2.0. Retain the applicable license, notices and modification disclosures if redistributing weights. |

The [viewer](app/index.html), [database loader](app/db.js), [server dependency block](serve.py), [test lockfile](tools/package-lock.json) and [runtime guide](docs/OPERATIONS.md) identify how to obtain each component. Historical benchmarks mention additional models and runtimes. They are not required by the viewer.

When distributing third-party components, include their full applicable license texts and required notices. Review transitive packages and any non-open components separately. This inventory does not replace those notices or grant permission for hosted services, logos or trademarks.
