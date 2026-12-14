# NLOG data sources

Review of nlog.nl done on 2026-12-13. The pages read are listed with each section. Pages marked "not read" were linked but not opened.

## https://www.nlog.nl/en/data-supply

It has no public data. It covers how operators must deliver data to TNO under Mining Act art. 123:
- Routes: TNO SFTP, email, USB stick or CD/DVD, or the Intakeportal (https://www.nlog.nl/en/deliver-data-intakeportal).
- Deadlines: seismic within 1 year of acquisition, borehole data within 12 weeks, production within 4 weeks after the month.
- Guidance PDFs (Dutch): https://www.nlog.nl/media/3754 (general), https://www.nlog.nl/media/3755 (geothermal production).

## Boreholes: https://www.nlog.nl/en/boreholes

- Per borehole: administrative data (always public), reports and composite logs (TIF/PDF), digital logs (LIS/LAS), samples, core measurements, lithostratigraphy, deviation.
- Logs and reports become public after 5 years.
- Bulk download, updated periodically: https://www.nlog.nl/sites/default/files/2026-09/thematische_data_boringen.zip (the source of this database).
- Map viewer: https://www.nlog.nl/nlog-mapviewer/ ; datacenter: https://www.nlog.nl/datacenter/brh-overview
- Not read: https://www.nlog.nl/en/rock-samples

## Seismic: https://www.nlog.nl/en/seismic-data

- Free download of lines and surveys from the map viewer or datacenter (https://www.nlog.nl/datacenter/?lang=en).
- Only QC'd 2D lines are on the map. Data not online: ask info@nlog.nl. TNO charges for the work: http://www.nlog.nl/sites/default/files/2023-03/Fees%20TNO%20Seismic%20Data%20Requests%202023.pdf
- Spec surveys are confidential for 10 years. Pre-stack 2D/3D can be requested; 3D pre-stack has a fee.
- Not read: https://www.nlog.nl/en/scan-2d-seismic-data

## Production and injection: https://www.nlog.nl/en/production-and-injection-data

- Monthly figures per borehole, licence, field and reservoir (oil, gas, salt, storage, geothermal), in the datacenter.
- From 2003-01-01 only. Published within 4 weeks after delivery.
- Not read: https://www.nlog.nl/en/node/860 (maximum production per gas field)

## Fields: https://www.nlog.nl/en/fields

- Annual report data (Mining Decree art. 113) released after 10 years, one XLSX per year 2003–2016, for example https://www.nlog.nl/sites/default/files/2026-02/release_annual_report_2016.xlsx
- Some years have structural map ZIPs, for example https://www.nlog.nl/sites/default/files/structural_maps_2005.zip
- Not read: https://www.nlog.nl/en/node/643 (field and licence search)

## Web services (checked 2026-12-13)

Found on https://www.nlog.nl/en/files-interactive-map. GetCapabilities and hit counts tested live on 2026-12-13.

- **WMS and WFS (GeoServer):** `https://www.gdngeoservices.nl/geoserver/nlog/ows`. WMS has 21 layers. WFS output formats include shape-zip, GeoJSON (`json`), CSV, KML and GML.
- **WFS layers and their native CRS** (from GetCapabilities). The data is served in these systems; NLOG says users must reproject:

| typeName | Content | Native CRS | Features |
| --- | --- | --- | --- |
| `nlog:gdw_ng_wll_all_utm` | All boreholes | EPSG:23031 (ED50 / UTM 31N) | 6,740 |
| `nlog:gdw_ng_trjctry_utm` | Borehole trajectories | EPSG:23031 | 5,519 |
| `nlog:gdw_ng_field_utm` | Fields | EPSG:23031 | not counted |
| `nlog:GDW_NG_FACILITY_UTM` | Mining facilities (platforms) | EPSG:23031 | not counted |
| `nlog:gdw_ng_licence_utm` | All licences | EPSG:4230 (ED50 geographic) | not counted |
| `nlog:gdw_ng_smc_grid_utm` | 3D seismic outlines | EPSG:4230 | not counted |
| `nlog:gdw_ng_smc_ln_utm` | 2D seismic lines | EPSG:4258 (ETRS89); the page's table says ED50 | not counted |

- Extra WMS-only layers: `gdw_ng_wll_cpl_utm`, `gdw_ng_wll_drl_utm`, `gdw_ng_wll_prd_utm`, and licences by type (`gdw_ng_licence_{co2,coal,earthheat,HYDROCARBONS,HYDROCARBONS_applied,salt,srp,str}_utm`).
- Download pattern used on the page: `...ows?service=WFS&version=1.0.0&request=GetFeature&typeName=nlog:<layer>&outputFormat=shape-zip&srs_name=epsg:<code>`.
- **ThermoGIS ArcGIS REST:** `https://gis.gdngeoservices.nl/standalone/rest/services/thermogis_gdn/` (stated on https://www.thermogis.nl/data-downloaden; not tested).
- INSPIRE copies on data.overheid.nl: oil and gas fields (dataset c994ac33-9f01-4dd9-b32f-af71f673d0c1), salt (8ef1b862-e14a-4512-a89c-754781791312). Not read.
- The map viewer (https://www.nlog.nl/nlog-mapviewer/) is an ArcGIS JS 4.11 app; its main bundle has no hard-coded service URLs.

## Models, maps and datasets: https://www.nlog.nl/en/models-maps-and-datasets

All 18 sub-pages read on 2026-12-13. No CRS is stated on any NLOG page except the WFS table above; ThermoGIS states RD New (EPSG:28992).

| Sub-page | Services | GIS downloads |
| --- | --- | --- |
| files-interactive-map | WMS/WFS above | Shapefile, GeoJSON, KML, GML per WFS layer |
| geological-maps | none (viewer on DINOloket) | DGM-deep v5 grids on /en/dgm-deep-v5-and-offshore: ARC ASCII + ZMAP zips per unit, Jan 2019 |
| thermogis | ThermoGIS ArcGIS REST | v3.1 NetCDF grids, RD New: https://www.thermogis.nl/publish/pages/10902/for_external_use_0.zip (51 MB) |
| reservoir-characteristics | none | ~68 zips: porosity/permeability 250 m grids, ARC ASCII + ZMAP, e.g. https://www.nlog.nl/sites/default/files/2021-11/knglg_kngls_phi.zip |
| seismic-velocities | none | VELMOD-3.2 grids (Mar 2024): https://www.nlog.nl/sites/default/files/2024-05/appendix_b_maps_grids.zip, format not stated |
| biostratigraphic-data | none | https://www.nlog.nl/sites/default/files/2025-11/nam_biostrat_20250313.zip (SBG + Excel with coordinates, 162 wells) |
| oil-and-gas-maps-netherlands | none | PDF only (Jan 2026) |
| geothermal-map-netherlands | none | PDF only (Jan 2026) |
| pressure-data | none | PDF maps + `pressure_data.xls` (data to 2012) |
| maturity | none | PDF only |
| gas-properties | none | PDF maps (2006) + `nlog_gascompos.xlsx` |
| geomechanical-data | none | PDF + 2 XLSX (41 wells) |
| pressure-southern-north-sea-psns-database | none | PDF + XLSX (corrected Feb 2021) |
| scpt-data | none | 2 zips (GEF-S cone tests) |
| epos-nl-data | none | Petrel project at Utrecht University (https://public.yoda.uu.nl/geo/UU01/7M15N6.html) |
| gravity-and-magnetic-field | none | on request only |
| temperature-data | none | on request only |
| spatial-planning | none | none |

Not read: DINOloket web services (https://www.dinoloket.nl/en/web-services), the English ThermoGIS downloads page, VELMOD-4/3.1/2/1 pages, the SCAN Dinantian page.

## Not found on the pages read

- The data pages themselves list no services; they are on files-interactive-map (see "Web services").
- No CRS statement (the CSVs answered this: ED50 UTM31, RD, WGS84 UTM31).
- No licence or terms of use on these pages. See "Terms of use" below.

## Terms of use

See the [data reuse notice](../DATA_LICENSE.md) for the 14 December 2026 review of the controlling Dutch terms, the official release checksum, WFS constraints and field-level checks. See [third-party notices](../THIRD_PARTY.md) for the map, software and model terms.
