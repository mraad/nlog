# Publication checks

Source: NLOG.NL (TNO – Geological Survey of the Netherlands).

## Select the release scope

A source release, a dataset mirror and a public application are different decisions. The `main` branch contains the source release. A source rebuild needs a separate download from NLOG. The [data notice](../DATA_LICENSE.md) describes the release and [third-party notices](../THIRD_PARTY.md) identify the external components.

| Material | Source release | Reason |
| --- | --- | --- |
| Original code, tests, documentation and setup instructions | Include | Preserve [MIT](../LICENSE) and source notices. |
| Converted explanatory text | Include with attribution | Retain the Dutch text, PDF filenames, source and conversion notes. |
| Questions, reference SQL, saved answers and timings | Include after inspection | These contain measurements and derived findings. Keep NLOG credit with copies. |
| Light-theme images | Include with credits | Keep the map attribution and the OSM copyright link nearby. |
| Images of Esri-hosted dark tiles | Keep local | Check permission for the specific publication before adding them. |
| ZIP, CSV, TXT, original PDFs, database, Parquet, caches and native exports | Exclude | Rebuild from the pinned public source. Avoid republishing personnel fields and free text. |
| Model files, binaries, virtual environments and installed dependencies | Exclude | Use the upstream distribution channels. |
| SSH material, API keys, local environment files and logs | Exclude | These can identify operators or disclose access details. |

## GitHub Pages

The [viewer](https://mraad.github.io/nlog/) serves the root of the independent `gh-pages` branch. Each visitor can download the projected coordinates, well identifiers, sample measurements and other selected columns in the eight Parquet files. See [the export SQL](../export_app_data.sql) for the column list. Keep the source credit with derived results.

1. Complete the release checks below.
2. Open a clean checkout of `gh-pages` in a separate directory.
3. Copy the six viewer files from `app/` to its root (`index.html`, `style.css`, `app.js`, `db.js`, `questions.js`, `config.js`).
4. Copy the eight reviewed Parquet files and `counts.json` to `data/`.
5. Keep `.nojekyll`, the software license and the data credit in the deployment.
6. Verify that `translationEndpoint` is null.
7. Review the staged file list for unexpected files.
8. Push the reviewed commit to `gh-pages`.
9. Run `node tools/check_app.mjs https://mraad.github.io/nlog/` from the source checkout after deployment.

## Check the public-facing files

1. Compare the download URL and checksum with the [README](../README.md#rebuild-the-viewer).
2. Read the [current Dutch disclaimer](https://www.nlog.nl/disclaimer).
3. Review the archive for new terms or changed content.
4. Run the clean build and native verification in the README.
5. Inspect the export column list in [export_app_data.sql](../export_app_data.sql).
6. Check the exported schema in DuckDB.

   ```sql
   SELECT DISTINCT file_name, name
   FROM parquet_schema('app/data/*.parquet')
   WHERE regexp_matches(lower(name), 'person|remark|owner|laboratory|lab_sample|confidential');
   ```

   The reviewed export returns no matches. This name check supplements manual inspection. It cannot identify personal information embedded in other columns.

7. Inspect the figures and query logs for personal or restricted content.
8. Run the [Chrome check](OPERATIONS.md#test-the-installation). Use `node tools/check_app.mjs` on a static server to omit the model tests.
9. Check that the copyright holders authorize MIT distribution of their original contributions.
10. Review every file in the candidate archive.

   ```sh
   unzip -Z1 tools/out/nlog-source.zip
   ```

## Review Git history separately

A ZIP made from selected working files does not contain Git history. Changing an existing repository to public exposes more than its latest tree. Ignore rules do not remove committed content. See [GitHub visibility changes](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility).

1. Inspect the branches and tags.

   ```sh
   git ls-remote --heads --tags origin
   ```

2. Review prior paths, including files deleted from the current checkout.

   ```sh
   git rev-list --objects --all
   ```

3. Inspect the identities in commit metadata locally. Keep this output private.

   ```sh
   git log --all --format='%an <%ae> | %cn <%ce>' | sort -u
   ```

4. Check the history and the proposed files with a trusted local secret scanner.
5. Inspect issues, PRs, comments, wiki pages, releases, Actions logs and artifacts separately.
6. Choose a publication method.

   If existing identities or old content should remain private, use an inspected source snapshot in a separate repository with a fresh history. Set an appropriate [commit email](https://docs.github.com/en/account-and-profile/how-tos/email-preferences/setting-your-commit-email-address) before the first commit. A future commit cannot erase prior metadata. Do not publish an existing repository until its history and related surfaces are acceptable.

## Separate checks for hosting

The local configuration provides no public authentication or rate limiting. A public web server exposes every served Parquet file for download. Reassess those files, data protection obligations, service terms, traffic limits and account entitlements before deployment. Keep SSH, model and MCP ports private. Use normal browser attribution, identification and caching for map requests.

## Request clarification when needed

Use the [NLOG contact page](https://www.nlog.nl/en/contact) for unresolved questions about data or converted documents. Use [Esri static map terms](https://doc.esri.com/en/arcgis-online/latest/reference/static-maps.html) for questions about ArcGIS Online images. No correspondence is required by this checklist when the relevant terms already cover the intended use.

Suggested enquiry for NLOG

> We plan to distribute an independent borehole viewer in a public source repository. It references the thematic borehole archive dated 23 September 2026. We would include attributed Markdown conversions of the stratigraphy, Rock-Eval and vitrinite explanatory PDFs, selected aggregate results and screenshots. Users would download the source archive directly from NLOG. Can you identify any file-specific restrictions or third-party permissions for these materials? The stratigraphy dictionary describes a confidentiality field absent from the public CSV. Is any additional exclusion needed for the published release?

Keep any response with the release record. Do not describe a drafted enquiry as permission received.
