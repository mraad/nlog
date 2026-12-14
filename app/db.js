// DuckDB-WASM in a dedicated worker. Loads the Parquet exports into tables, then locks the
// engine (no file or network access, no config changes), following zarr-sql-views runtime.ts.
import * as duckdb from 'https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.33.1-dev57.0/+esm';

export const ROW_CAP = 50000;
export const coordinates = ['lon', 'lat', 'z'];
export const isMap = (columns) => coordinates.every((c) => columns.includes(c));
export const cappedQuery = (sql) => `SELECT * FROM (${sql}) LIMIT ${ROW_CAP + 1}`;

export async function openDb(onProgress = () => {}) {
  const bundle = await duckdb.selectBundle(duckdb.getJsDelivrBundles());
  // Workers must be same-origin: wrap the CDN worker in a Blob.
  const workerUrl = URL.createObjectURL(
    new Blob([`importScripts("${bundle.mainWorker}");`], { type: 'text/javascript' }),
  );
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), new Worker(workerUrl));
  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
  URL.revokeObjectURL(workerUrl);
  const conn = await db.connect();

  onProgress('Downloading data…');
  const manifest = await fetch('data/counts.json');
  if (!manifest.ok) throw new Error('Missing data/counts.json. Run export_app_data.sql first.');
  const tables = Object.keys(await manifest.json());
  if (!tables.length || tables.some((name) => !/^[a-z][a-z0-9_]*$/.test(name))) {
    throw new Error('Invalid table names in counts.json');
  }
  const buffers = await Promise.all(tables.map(async (name) => {
    const res = await fetch(`data/${name}.parquet`);
    if (!res.ok) throw new Error(`data/${name}.parquet: HTTP ${res.status}. Run export_app_data.sql first.`);
    return new Uint8Array(await res.arrayBuffer());
  }));
  const counts = {};
  for (const [i, name] of tables.entries()) {
    onProgress(`Loading ${name}…`);
    await db.registerFileBuffer(`${name}.parquet`, buffers[i]);
    await conn.query(`CREATE TABLE ${name} AS SELECT * FROM read_parquet('${name}.parquet')`);
    await db.dropFile(`${name}.parquet`);
    counts[name] = Number((await conn.query(`SELECT count(*) AS n FROM ${name}`)).get(0).n);
  }
  await conn.query('SET enable_external_access = false');
  await conn.query('SET lock_configuration = true');

  return {
    counts,
    /** Run SQL and return plain row objects (BigInt → Number, other Arrow objects → string), plus `.columns`. */
    async query(sql) {
      return toRecords(await conn.query(sql));
    },
  };
}

function toRecords(table) {
  const names = table.schema.fields.map((f) => f.name);
  const cols = names.map((n) => table.getChild(n));
  const dates = table.schema.fields.map((f) => String(f.type).startsWith('Date'));
  const out = new Array(table.numRows);
  for (let i = 0; i < table.numRows; i++) {
    const row = {};
    for (let c = 0; c < names.length; c++) {
      const v = cols[c].get(i);
      row[names[c]] = dates[c] && v != null ? new Date(v).toISOString().slice(0, 10) : plain(v);
    }
    out[i] = row;
  }
  out.columns = names; // kept so an empty result still has its column names
  return out;
}

function plain(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'object' && !(v instanceof Date)) return String(v);
  return v;
}
