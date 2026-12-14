# NLOG data and reuse notice

**Source: NLOG.NL (TNO – Geological Survey of the Netherlands).**

Reviewed 14 December 2026 for the thematic borehole release of 23 September 2026.

This notice records the source terms and the processing done by this project. It grants no new rights over third-party material. The [MIT license](LICENSE) covers original project software and original accompanying documentation. It does not relicense the NLOG information, converted source documents, database contents, screenshots, map layers, marks, model weights or third-party software.

This is an independent viewer. NLOG, TNO and the Dutch government have not endorsed it. The project name identifies the source. No right to use their logos or imply official status is granted.

## Which terms apply

| Authority | Use |
| --- | --- |
| [Dutch disclaimer](https://www.nlog.nl/disclaimer) | Controlling text. See *Intellectuele eigendomsrechten*. The version reviewed is dated 9 August 2016. |
| [English disclaimer](https://www.nlog.nl/en/disclaimer) | Translation. The Dutch version prevails in a conflict. Dutch law applies. |
| [Boreholes](https://www.nlog.nl/en/boreholes) | Public access page for the six thematic datasets and the source archive. |
| [Data supply](https://www.nlog.nl/en/data-supply) | Obligations for operators who submit data. Use the disclaimer to assess downstream reuse. |
| [WFS capabilities](https://www.gdngeoservices.nl/geoserver/nlog/ows?service=WFS&request=GetCapabilities&version=2.0.0) | The service lists no fees and refers users to the Dutch disclaimer for access constraints. |

NLOG permits downloading, copying, making information public, distributing and simplifying it. The Dutch provision on copying, reproduction and editing specifies source credit. Keep that credit with copies, extracts, processed data, figures and reports. The reviewed pages specify no particular citation format. They do not designate this entire release as CC0, CC BY, MIT or public domain. No express noncommercial condition was found in those provisions. This does not establish rights to every third-party contribution or every commercial use.

The disclaimer reserves intellectual property rights and treats software separately. It can change. Check the current text and any file-specific conditions when you obtain a new release. Do not use this notice to release restricted operator submissions or material obtained under a separate agreement.

## Attribution for reuse

For a table, download or figure, retain this credit.

> Source: NLOG.NL (TNO – Geological Survey of the Netherlands).

For a modified dataset, add the release date, the [source page](https://www.nlog.nl/en/boreholes), the [Dutch terms](https://www.nlog.nl/disclaimer) and a description of your changes. For example, a report based on this viewer can add the following sentence.

> The NLOG borehole viewer processed the 23 September 2026 release, interpolated sample positions and transformed coordinates for display.

Keep the credit with a standalone export. A README in a different repository can become separated from a copied file. Add the appropriate [map credits](THIRD_PARTY.md#maps-and-screenshots) to figures that include a basemap.

## Provenance and scope

[Official ZIP file](https://www.nlog.nl/sites/default/files/2026-09/thematische_data_boringen.zip) · 56,704,710 bytes · SHA-256

```text
fd90d756df002a42a86306e49a5b704877f1e2104aeb6c9c6a984fab31070a4b
```

The local archive and a fresh download from NLOG had the same digest. This establishes the version that was checked. It does not determine rights.

| CSV prefix in the archive | Native rows | Browser table | Browser rows |
| --- | ---: | --- | ---: |
| nlog_dirstelsel | 1,320,052 | station | 1,319,545 |
| nlog_stratstelsel | 111,651 | stratigraphy | 111,438 |
| nlog_poroperm | 219,667 | poroperm | 219,667 |
| nlog_rockeval | 45,840 | rock_eval | 45,840 |
| nlog_vitriniet | 4,280 | vitrinite | 4,280 |
| nlog_gascompos | 1,427 | gas | 1,427 |

The [build](build_nlog_db.sql) reads the six CSVs. It derives 6,596 wellheads, interprets two-digit dates in the century ending in 2026, and constructs 2D UTM zone 31N geometry (EPSG:32631). It interpolates sample position and vertical depth along survey stations. The [browser export](export_app_data.sql) converts positions to EPSG:4326 and uses positive-up elevation for display. It excludes unusable positions and retains 141,378 selected path vertices. Read the [measurement notes](docs/DATA_NOTES.md) before interpreting depth, dates, units or uncertainty.

The source distribution contains scripts, selected findings, questions, reference SQL, benchmark results, screenshots and two [Markdown transcriptions](docs/pdf/) from three explanatory PDFs. Two PDFs have the same text. The transcriptions preserve the Dutch text with layout changes. The project identified no additional rights notice in those PDFs. Keep their origin and conversion notes. The public download has no separate license file. If a document carries different terms in another release, follow those terms or omit it.

The [GitHub Pages viewer](https://mraad.github.io/nlog/) publishes eight downloadable Parquet files and row counts on the `gh-pages` branch. The same NLOG credit and conditions apply to these derived data.

The `main` source distribution excludes the ZIP, original PDF and tabular files, native database, browser Parquet files, model weights and service logs. Obtain data directly from NLOG with the [reproduction procedure](README.md#rebuild-the-viewer).

## Confidentiality and privacy

NLOG distinguishes administrative data from logs and reports that have a confidentiality period. The five-year period on the borehole page concerns those logs and reports. A laboratory date or last-update date alone cannot establish eligibility for release.

- All 1,427 gas records have `CONFIDENTIALITY_BLN = 'N'`. The [verification script](verify_nlog_db.sql) rejects unknown or different flags for this release.
- The [stratigraphy dictionary](docs/pdf/stratstelsel_beschrijving.md) describes a `CONFIDENTIALITY_CD` field and identifies attributes subject to confidentiality. This release's CSV omits the field. Individual status cannot be reconstructed from it. Use the official published release. Do not infer permission for unpublished records.
- The laboratory field `EXEC_PERSON` contains 24,241 non-null Rock-Eval entries and 366 vitrinite entries. The browser export omits that field, laboratory identifiers and free-text remarks. Keep the native database outside the public web root. Do not assume that other releases use the same schema.
- A published result can still contain well names, coordinates and other source information. Review exported queries, popups, screenshots and benchmark files before sharing them.
- Saved queries run locally. A new English question goes to the configured model server with schema information and examples. Do not include personal or restricted information in questions. External map and library requests can disclose client connection information and the visible map area.

## Limits and questions

NLOG supplies information without assurances of accuracy, availability or completeness and limits its liability. Analysis, model output and interpolation can introduce errors. Verify the original evidence before using a result for an operational decision.

For unclear document rights, a confidentiality conflict, or a proposed redistribution outside this scope, use [NLOG contact](https://www.nlog.nl/en/contact). Identify the release, file, intended use and any conflicting notice. Keep any written response with the release record. Do not send personal records with a routine enquiry.
