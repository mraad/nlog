// NLOG boreholes in 3D: ArcGIS Maps SDK 5.2 draws everything (SceneView, WebGL2 on the GPU);
// DuckDB-WASM answers every query. Data: app/data/*.parquet from export_app_data.sql.
import { translationEndpoint } from './config.js';
import { questions } from './questions.js';
import { openDb, ROW_CAP, cappedQuery, coordinates, isMap } from './db.js';

const [Map, Basemap, WebTileLayer, Ground, FeatureLayer, WFSLayer, Graphic, reactiveUtils] = await $arcgis.import([
  '@arcgis/core/Map.js',
  '@arcgis/core/Basemap.js',
  '@arcgis/core/layers/WebTileLayer.js',
  '@arcgis/core/Ground.js',
  '@arcgis/core/layers/FeatureLayer.js',
  '@arcgis/core/layers/WFSLayer.js',
  '@arcgis/core/Graphic.js',
  '@arcgis/core/core/reactiveUtils.js',
]);

const GEOSERVER = 'https://www.gdngeoservices.nl/geoserver/nlog/ows';
const WGS84 = { wkid: 4326 };
const $ = (id) => document.getElementById(id);

// State exposed for the headless check (tools/check_app.mjs).
const state = (window.__nlog = { ready: false, counts: null, layers: {}, errors: [] });

const PRESETS = [
  {
    label: 'Porosity samples (every 5th, %)',
    sql: `SELECT wellbore, ah, porosity AS value, perm_h, unit_nm, lon, lat, z
FROM poroperm WHERE porosity IS NOT NULL AND oid % 5 = 0`,
  },
  {
    label: 'Horizontal permeability (log10 mD, every 5th)',
    sql: `SELECT wellbore, ah, perm_h, log10(perm_h) AS value, unit_nm, lon, lat, z
FROM poroperm WHERE perm_h > 0 AND oid % 5 = 0`,
  },
  {
    label: 'Rotliegend tops (RO*)',
    sql: `SELECT wellbore, unit_cd, unit_nm AS category, top_ah, lon, lat, z
FROM stratigraphy WHERE unit_cd LIKE 'RO%'`,
  },
  {
    label: 'Chalk Group tops (CK*)',
    sql: `SELECT wellbore, unit_cd, unit_nm AS category, top_ah, lon, lat, z
FROM stratigraphy WHERE unit_cd LIKE 'CK%'`,
  },
  {
    label: 'Rock-Eval total organic carbon (%)',
    sql: `SELECT wellbore, ah, sample_type, value, lon, lat, z
FROM rock_eval WHERE parameter = 'totaal organisch koolstof [%]' AND value IS NOT NULL`,
  },
  {
    label: 'Vitrinite reflectance (%Rr)',
    sql: `SELECT wellbore, ah, value, lon, lat, z
FROM vitrinite WHERE parameter LIKE 'vitrinite reflectance (random, mean)%' AND value IS NOT NULL`,
  },
  {
    label: 'Gas samples: methane (mixed units)',
    sql: `SELECT wellbore, ah, formation, unit, methane AS value, co2, n2, lon, lat, z
FROM gas WHERE methane IS NOT NULL`,
  },
  {
    label: 'Bottom of wells deeper than 5 km TVD',
    sql: `SELECT w.wellbore, w.max_ah, w.max_tv AS value, s.lon, s.lat, s.z
FROM wellbore w JOIN station s ON s.nitg_nr = w.nitg_nr AND s.ah = w.max_ah
WHERE w.max_tv > 5000`,
  },
];

const status = (msg, isError = false) => {
  $('status').textContent = msg;
  $('status').className = isError ? 'error' : '';
};

// ---------- theme ----------
// Light: OSM tiles. Dark: Esri Dark Gray Canvas tiles (keyless; CARTO's dark tiles now need a key).
// Wells get a contrasting colour.
const THEMES = {
  light: {
    tiles: { urlTemplate: 'https://tile.openstreetmap.org/{level}/{col}/{row}.png' },
    credit: '',
    path: [60, 60, 70, 0.9],
    head: [20, 20, 20],
  },
  dark: {
    tiles: { urlTemplate: 'https://services.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{level}/{row}/{col}' },
    credit: 'Esri, HERE, Garmin, GIS user community, ',
    path: [205, 210, 225, 0.9],
    head: [240, 240, 245],
  },
};
const savedTheme = localStorage.getItem('nlog-theme');
let theme = Object.hasOwn(THEMES, savedTheme) ? savedTheme :
  (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

const sceneEl = $('scene');
sceneEl.map = new Map({
  ground: new Ground({ navigationConstraint: { type: 'none' }, opacity: $('ground').valueAsNumber }),
});
function applyTheme() {
  const { tiles, credit } = THEMES[theme];
  document.body.classList.toggle('calcite-mode-dark', theme === 'dark');
  $('theme').value = theme;
  $('mapCredit').textContent = credit;
  sceneEl.map.basemap = new Basemap({ baseLayers: [new WebTileLayer({ ...tiles, copyright: credit + $('osmCredit').textContent })] });
}
applyTheme();
sceneEl.camera = { position: { longitude: 4.9, latitude: 50.75, z: 230000 }, heading: 0, tilt: 55 };
const dbReady = openDb((msg) => status(msg)); // loads while the scene initialises
dbReady.catch(() => {}); // a failure is reported where it is awaited, at startup below
await sceneEl.viewOnReady();
const view = sceneEl.view;
// The ground is see-through, so the sky shows through it: dark mode swaps the sky for a dark colour.
const applyEnvironment = () => {
  const dark = theme === 'dark';
  view.environment.background = dark ? { type: 'color', color: [16, 16, 20, 1] } : null;
  view.environment.atmosphereEnabled = !dark;
  view.environment.starsEnabled = !dark;
};
applyEnvironment();

// Live GeoServer layers (WFS), draped on the ground.
const wfs = (name, title, visible) =>
  new WFSLayer({ url: GEOSERVER, name, title, visible, elevationInfo: { mode: 'on-the-ground' } });
const wfsLayers = [
  wfs('nlog:gdw_ng_licence_utm', 'Licences (WFS)', false),
  wfs('nlog:gdw_ng_field_utm', 'Fields (WFS)', true),
  wfs('nlog:GDW_NG_FACILITY_UTM', 'Facilities (WFS)', true),
];
sceneEl.map.addMany(wfsLayers);
// The GeoServer is optional: a failure is reported but does not stop the app.
for (const l of wfsLayers) l.load().catch((e) => state.errors.push(`wfs ${l.title}: ${e.message}`));

// ---------- layer building ----------
const safeName = (n) => (/^[A-Za-z_]/.test(n) ? n : `f_${n}`).replace(/[^A-Za-z0-9_]/g, '_');

function fieldsFor(records) {
  const keys = Object.keys(records[0] ?? {}).filter((k) => !coordinates.includes(k));
  const taken = new Set(['__oid']);
  return keys.map((k) => {
    // Two columns can map to one safe name ("x y" and "x_y"): number the later ones.
    let name = safeName(k);
    for (let n = 2; taken.has(name); n++) name = `${safeName(k)}_${n}`;
    taken.add(name);
    const sample = records.find((r) => r[k] !== null)?.[k];
    return { name, alias: k, type: typeof sample === 'number' ? 'double' : 'string', key: k };
  });
}

function attributes(rec, fields, oid) {
  const a = { __oid: oid };
  for (const f of fields) {
    const v = rec[f.key];
    a[f.name] = f.type === 'double' ? (typeof v === 'number' ? v : null) : v === null ? null : String(v);
  }
  return a;
}

function featureLayer({ title, geometryType, graphics, fields, renderer, elevationInfo }) {
  return new FeatureLayer({
    title,
    source: graphics,
    geometryType,
    hasZ: true,
    spatialReference: WGS84,
    objectIdField: '__oid',
    fields: [{ name: '__oid', type: 'oid' }, ...fields.map(({ name, alias, type }) => ({ name, alias, type }))],
    renderer,
    elevationInfo: elevationInfo ?? { mode: 'absolute-height' },
    popupTemplate: {
      title: fields.some((f) => f.name === 'wellbore') ? '{wellbore}' : title,
      content: [{ type: 'fields', fieldInfos: fields.map((f) => ({ fieldName: f.name, label: f.alias })) }],
    },
  });
}

function pointLayer(title, records, k, renderer, elevationInfo) {
  const fields = fieldsFor(records);
  const graphics = records.map(
    (r, i) =>
      new Graphic({
        geometry: { type: 'point', longitude: r.lon, latitude: r.lat, z: r.z * k, spatialReference: WGS84 },
        attributes: attributes(r, fields, i + 1),
      }),
  );
  return featureLayer({ title, geometryType: 'point', graphics, fields, renderer, elevationInfo });
}

/** Records sorted by nitg_nr then depth → one 3D polyline per wellbore. */
function pathLayer(title, records, k) {
  const fields = [{ name: 'wellbore', alias: 'wellbore', type: 'string', key: 'wellbore' },
    { name: 'nitg_nr', alias: 'nitg_nr', type: 'string', key: 'nitg_nr' }];
  const graphics = [];
  let start = 0;
  for (let i = 1; i <= records.length; i++) {
    if (i < records.length && records[i].nitg_nr === records[start].nitg_nr) continue;
    if (i - start >= 2) {
      const path = [];
      for (let j = start; j < i; j++) path.push([records[j].lon, records[j].lat, records[j].z * k]);
      graphics.push(new Graphic({
        geometry: { type: 'polyline', paths: [path], hasZ: true, spatialReference: WGS84 },
        attributes: attributes(records[start], fields, graphics.length + 1),
      }));
    }
    start = i;
  }
  return featureLayer({ title, geometryType: 'polyline', graphics, fields, renderer: pathRenderer() });
}

const pathRenderer = () => ({
  type: 'simple',
  symbol: { type: 'line-3d', symbolLayers: [{ type: 'line', size: 1.5, material: { color: THEMES[theme].path } }] },
});
const headRenderer = () => ({ type: 'simple', symbol: icon(THEMES[theme].head, 4) });

const icon = (color, size = 6) => ({
  type: 'point-3d',
  symbolLayers: [{ type: 'icon', resource: { primitive: 'circle' }, size, material: { color }, outline: { color: [0, 0, 0, 0.4], size: 0.5 } }],
});

const PALETTE = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f',
  '#bcbd22', '#17becf', '#393b79', '#637939', '#8c6d31', '#843c39', '#7b4173', '#3182bd'];

function resultRenderer(records) {
  const first = records[0];
  if ('value' in first) {
    const vals = records.map((r) => r.value).filter((v) => typeof v === 'number').sort((a, b) => a - b);
    const q = (p) => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))] ?? 0;
    return {
      type: 'simple',
      symbol: icon([128, 128, 128]),
      visualVariables: [{
        type: 'color',
        field: 'value',
        stops: [
          { value: q(0.05), color: '#2c7bb6' },
          { value: q(0.5), color: '#ffffbf' },
          { value: q(0.95), color: '#d7191c' },
        ],
      }],
    };
  }
  if ('category' in first) {
    const freq = Object.create(null);
    for (const r of records) freq[r.category] = (freq[r.category] ?? 0) + 1;
    const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, PALETTE.length);
    return {
      type: 'unique-value',
      field: 'category',
      defaultSymbol: icon([150, 150, 150]),
      defaultLabel: 'Other',
      uniqueValueInfos: top.map(([v], i) => ({ value: v, label: v, symbol: icon(PALETTE[i]) })),
    };
  }
  return { type: 'simple', symbol: icon([230, 80, 20]) };
}

/** Wait until the layer view has drawn, then record feature count and the 3D feature limit flag. */
async function track(layer, count) {
  // A new query or exaggeration change can remove this layer while it draws.
  const removed = () => sceneEl.map.layers.indexOf(layer) < 0;
  let lv;
  try {
    lv = await view.whenLayerView(layer);
    await reactiveUtils.whenOnce(() => removed() || !lv.updating);
  } catch (error) {
    if (removed()) return;
    throw error;
  }
  if (removed()) return;
  state.layers[layer.title] = { features: count, exceeded: lv.maximumNumberOfFeaturesExceeded };
  return lv.maximumNumberOfFeaturesExceeded;
}

function replaceLayer(oldLayer, newLayer) {
  const idx = sceneEl.map.layers.indexOf(oldLayer);
  if (idx >= 0) {
    sceneEl.map.remove(oldLayer);
    sceneEl.map.add(newLayer, idx);
  } else sceneEl.map.add(newLayer);
  return newLayer;
}

// ---------- app ----------

let db;
const exag = () => $('exag').valueAsNumber;
let pathRecords = [];
let pathsLayer = null;
let headsLayer = null;
let result = null;
let resultLayer = null;

async function drawPaths() {
  pathsLayer = replaceLayer(pathsLayer, pathLayer('Well paths', pathRecords, exag()));
  await track(pathsLayer, pathsLayer.source.length);
}

async function drawResult() {
  if (!result) return;
  resultLayer = replaceLayer(resultLayer, pointLayer(result.title, result.records, exag(), result.renderer));
  const layer = resultLayer;
  const exceeded = await track(layer, result.records.length);
  if (layer !== resultLayer) return;
  $('result').textContent = result.message + (exceeded ? ' Not all points drawn (3D feature limit): narrow the query.' : '');
}

function clearResult() {
  result = null;
  if (!resultLayer) return;
  sceneEl.map.remove(resultLayer);
  delete state.layers[resultLayer.title];
  resultLayer = null;
}

if (translationEndpoint) {
  $('translation').hidden = false;
  $('destination').textContent = 'Sends the question via ' + new URL(translationEndpoint, location.href).host;
}

async function translate(question) {
  if (!translationEndpoint || !$('translation').open) throw new Error('English translation is off.');
  async function rpc(method, params, id) {
    const response = await fetch(translationEndpoint, {
      redirect: 'error',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      signal: AbortSignal.timeout(100000),
    });
    if (!response.ok) throw new Error('Translation unavailable. Start uv run serve.py and check the model tunnel.');
    if (!id) return;
    const { result, error } = await response.json();
    if (error) throw new Error(error.message);
    if (result.isError) throw new Error(result.content[0].text);
    return result;
  }
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'nlog', version: '1' } }, 1);
  await rpc('notifications/initialized', {});
  const answer = await rpc('tools/call', { name: 'text_to_sql', arguments: { question } }, 2);
  return answer.content[0].text;
}

async function runQuery(ask = false) {
  let sql = $('sql').value.trim().replace(/;+\s*$/, '');
  // Capture the title now. The user can switch presets while the query runs.
  const saved = !ask && $('saved').value && $('saved').selectedOptions[0].text;
  $('savedTitle').hidden = !saved;
  if (saved) $('savedTitle').textContent = saved;
  const title = `Query: ${ask ? 'Custom SQL' : saved || $('preset').value}`;
  clearResult(); // a failed or empty query must not leave the previous result on screen
  $('summary').hidden = true;
  $('saved').disabled = $('ask').disabled = $('run').disabled = true;
  $('preset').disabled = $('sql').readOnly = ask;
  state.queryError = null;
  $('result').className = '';
  try {
    if (ask) {
      const question = $('question').value.trim();
      if (!question) throw new Error('Enter an English question.');
      $('result').textContent = 'Translating…';
      sql = await translate(question);
      $('saved').value = '';
      $('preset').value = 'Custom SQL';
      $('sql').value = sql;
    }
    $('result').textContent = 'Running…';
    const t0 = performance.now();
    const rows = await db.query(cappedQuery(sql));
    const ms = Math.round(performance.now() - t0);
    const capped = rows.length > ROW_CAP;
    if (capped) rows.length = ROW_CAP;
    if (!isMap(rows.columns)) {
      const lines = rows.slice(0, 100).map((row) => rows.columns.map((key) => row[key] ?? 'NULL').join('  '));
      $('summary').textContent = [rows.columns.join('  '), ...lines].join('\n');
      $('summary').hidden = false;
      const count = rows.length === 1 ? '1 row' : `${rows.length}${capped ? '+' : ''} rows`;
      $('result').textContent = `${count} in ${ms} ms.` +
        (lines.length < rows.length ? ` Showing the first ${lines.length}.` : '');
      return;
    }
    const records = rows.filter((r) => coordinates.every((c) => typeof r[c] === 'number'));
    const dropped = rows.length - records.length;
    const message = `${records.length.toLocaleString()} rows in ${ms} ms` +
      `${capped ? ` (capped at ${ROW_CAP.toLocaleString()})` : ''}.` +
      `${dropped ? ` ${dropped.toLocaleString()} rows without lon/lat/z not drawn.` : ''}`;
    $('result').textContent = message;
    if (!records.length) return;
    result = { records, title, message, renderer: resultRenderer(records) };
    await drawResult();
  } catch (e) {
    $('result').className = 'error';
    $('result').textContent = e.message;
    state.queryError = e.message;
  } finally {
    $('preset').disabled = $('sql').readOnly = false;
    $('saved').disabled = $('ask').disabled = $('run').disabled = false;
  }
}

// Controls
for (const [topic, entries] of Object.entries(questions)) {
  const group = document.createElement('optgroup');
  group.label = topic;
  for (const [question, sql] of Object.entries(entries)) group.append(new Option(question, sql));
  $('saved').append(group);
}
$('saved').addEventListener('change', async () => {
  if (!$('saved').value) return;
  $('preset').value = 'Custom SQL';
  $('sql').value = $('saved').value;
  await runQuery();
  const output = $('summary').hidden ? $('result') : $('summary');
  output.scrollIntoView({ block: 'nearest' });
});
for (const p of PRESETS) $('preset').add(new Option(p.label, p.label));
$('preset').add(new Option('Custom SQL', 'Custom SQL'));
$('preset').addEventListener('change', () => {
  $('saved').value = '';
  const p = PRESETS.find((x) => x.label === $('preset').value);
  if (p) $('sql').value = p.sql;
});
$('sql').value = PRESETS[0].sql;
$('sql').addEventListener('input', () => {
  $('saved').value = '';
  $('preset').value = 'Custom SQL';
});
$('run').addEventListener('click', () => runQuery());
$('ask').addEventListener('click', () => runQuery(true));
for (const id of ['ground', 'exag']) {
  const update = () => { $(id + 'Out').value = $(id).value + (id === 'exag' ? '×' : ''); };
  $(id).addEventListener('input', update);
  update();
}
$('ground').addEventListener('input', () => { sceneEl.map.ground.opacity = $('ground').valueAsNumber; });
$('exag').addEventListener('change', () => Promise.all([drawPaths(), drawResult()]));
$('theme').addEventListener('change', (e) => {
  theme = e.target.value;
  localStorage.setItem('nlog-theme', theme);
  applyTheme();
  applyEnvironment();
  if (pathsLayer) pathsLayer.renderer = pathRenderer();
  if (headsLayer) headsLayer.renderer = headRenderer();
});

try {
  db = await dbReady;
  state.counts = db.counts;
  $('tables').textContent = Object.keys(db.counts).join(', ');
  status('Building wellheads and well paths…');
  const heads = await db.query('SELECT wellbore, nitg_nr, uwi, max_ah, max_tv, lon, lat, 0.0 AS z FROM wellbore');
  headsLayer = pointLayer('Wellheads', heads, 1, headRenderer(), { mode: 'on-the-ground' });
  sceneEl.map.add(headsLayer);
  // Pre-thinned in export_app_data.sql (every 10th station plus first and last).
  pathRecords = await db.query(
    'SELECT p.nitg_nr, w.wellbore, p.lon, p.lat, p.z FROM path p JOIN wellbore w USING (nitg_nr) ORDER BY p.nitg_nr, p.ah');
  await Promise.all([track(headsLayer, heads.length), drawPaths()]);
  const c = db.counts;
  status(`${c.wellbore.toLocaleString()} wellbores, ${c.station.toLocaleString()} survey stations, ` +
    `${c.poroperm.toLocaleString()} poro/perm samples loaded.`);
  $('saved').disabled = $('ask').disabled = $('run').disabled = false;
  state.ready = true;
} catch (e) {
  status(e.message, true);
  state.errors.push(`startup: ${e.message}`);
}
