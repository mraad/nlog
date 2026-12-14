// Headless check of the 3D viewer. Serve app/ first (see CLAUDE.md), then:
//   cd tools && node check_app.mjs [http://127.0.0.1:8765/]     (BLOCK_WFS=1 simulates a GeoServer outage)
// Fails on: console/page errors, 401/403 or generateToken requests (sign-in prompts),
// DuckDB table counts different from app/data/counts.json, a layer over the 3D feature limit,
// a preset query that draws nothing. Writes tools/out/app.png.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';

const url = process.argv[2] ?? 'http://127.0.0.1:8765/';
const problems = [];

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  // WebGL2 without a GPU: SwiftShader through ANGLE.
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const GEOSERVER = /gdngeoservices\.nl/; // optional external service: its failures are warnings
page.on('console', (m) => {
  if (m.type() !== 'error') return;
  // Network errors name the GeoServer URL; the SDK's own load errors name the layer title "(WFS)".
  if (GEOSERVER.test(m.location()?.url ?? '') || /\(WFS\)/.test(m.text())) console.warn(`warning: ${m.text()}`);
  else problems.push(`console: ${m.text()}`);
});
// BLOCK_WFS=1 simulates a GeoServer outage: the check must still pass.
if (process.env.BLOCK_WFS) await page.route(GEOSERVER, (route) => route.abort());
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('response', (r) => [401, 403].includes(r.status()) && problems.push(`HTTP ${r.status()}: ${r.url()}`));
page.on('request', (r) => /generateToken|oauth2/i.test(r.url()) && problems.push(`sign-in request: ${r.url()}`));

// A retired theme name must fall back to the system preference.
await page.addInitScript(() => localStorage.setItem('nlog-theme', 'retired'));
const staticSite = new URL(url).hostname.endsWith('.github.io') || process.env.CHECK_STATIC === '1';
if (staticSite) page.on('request', r => {
  if (new URL(r.url()).pathname.endsWith('/mcp')) problems.push('Static site called MCP');
});
await page.goto(url);
try {
  await page.waitForFunction(() => window.__nlog?.ready || window.__nlog?.errors.some((e) => e.startsWith('startup')), null, { timeout: 240000 });
} catch (e) {
  console.error('startup timeout; status:', await page.textContent('#status').catch(() => '?'));
  console.error('__nlog:', JSON.stringify(await page.evaluate(() => window.__nlog).catch(() => null)));
  console.error(`problems:\n- ${problems.join('\n- ')}`);
  mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
  await page.screenshot({ path: new URL('./out/app.png', import.meta.url).pathname });
  await browser.close();
  process.exit(1);
}

// Independent baseline for the 2026-09-23 release. The manifest alone cannot catch a filtered export.
const EXPECTED = { wellbore: 6596, station: 1319545, path: 141378, stratigraphy: 111438,
  poroperm: 219667, rock_eval: 45840, vitrinite: 4280, gas: 1427 };
const manifest = await (await fetch(new URL('data/counts.json', url))).json();
if (!await page.evaluate(() => ['ground', 'exag'].every(id =>
  document.getElementById(id + 'Out').value === document.getElementById(id).value + (id === 'exag' ? '×' : ''))))
  problems.push('Slider output does not match input');
if (!await page.evaluate(() => document.querySelector('#theme').value ===
    (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')))
  problems.push('Invalid saved theme did not fall back to the system preference');
if (await page.getAttribute('#osmCredit', 'href') !== 'https://www.openstreetmap.org/copyright' ||
    !await page.isVisible('footer a[href="https://www.nlog.nl/disclaimer"]'))
  problems.push('Missing map or data attribution link');
const startup = await page.evaluate(() => structuredClone(window.__nlog));
for (const [t, n] of Object.entries(EXPECTED)) {
  if (manifest[t] !== n || startup.counts?.[t] !== n) problems.push(`count ${t}: got ${startup.counts?.[t]}, expected ${n}`);
}

const canTranslate = await page.isVisible('#translation');
if (await page.isVisible('#ask')) problems.push('Translation must start closed');
if (staticSite && canTranslate) problems.push('Static site offers translation');
if (process.env.CHECK_LLM && !canTranslate) throw new Error('Translation is disabled');
if (canTranslate) {
  await page.click('#translation summary');
  // A rejected input must not grow the history of service failures.
  await page.fill('#question', ' ');
  await page.click('#ask');
  await page.waitForSelector('#result.error');
  if (!await page.evaluate(() => window.__nlog.queryError && !window.__nlog.errors.some(e => e.startsWith('query:'))))
    problems.push('Missing or unbounded query diagnostics');
}

for (const [sql, expected] of [
  ['SELECT min(measurement_date) AS earliest FROM rock_eval', 'earliest\n1987-04-11'],
  ['SELECT count(*) AS wells FROM wellbore WHERE n_stations=0 AND max_ah IS NULL AND max_tv IS NULL', 'wells\n7'],
  ['SELECT count(*) AS wells FROM wellbore WHERE n_stations<20', 'wells\n1463'],
]) {
  await page.fill('#sql', sql);
  await page.click('#run');
  await page.waitForFunction(() => !document.querySelector('#run').disabled);
  const actual = await page.textContent('#summary');
  if (actual !== expected) problems.push(`${sql} returned ${actual}, expected ${expected}`);
}

if (await page.evaluate(() => window.__nlog.queryError)) problems.push('Stale query error after success');

if (process.env.CHECK_LLM) {
  const cases = readFileSync(new URL('./nlog_cases.tsv', import.meta.url), 'utf8').split('\n');
  for (const [question, expected] of [
    ['Map wells deeper than 5000 metres TVD', /^11 rows /],
    ['Map wellheads within 10 km of A05-01', /^1 rows /],
    ['Count distinct wells with both Chalk and Rotliegend tops.', /\n1679$/],
    ['How many gas samples were analyzed more than 30 days after sampling?', /\n96$/],
    ['How many gas samples were collected since 2000?', /\n7$/],
    ['How many Chalk intervals have more than 300 m of vertical thickness using top and bottom elevations?', /\n2608$/],
    ['How many Rock-Eval TOC readings are below the reliability threshold?', /\n1012$/],
    [cases[8].split('\t')[1], /\n736$/],
    [cases[48].split('\t')[1], /\n1817$/],
  ]) {
    await page.fill('#question', question);
    await page.click('#ask');
    await page.waitForFunction(() => !document.querySelector('#ask').disabled, null, { timeout: 120000 });
    const summary = await page.isVisible('#summary');
    const answer = await page.textContent(summary ? '#summary' : '#result');
    if (!question.startsWith('Map ') && (!summary || answer.split('\n').length !== 2)) problems.push(question + ' expected a single total');
    console.log(question, answer, await page.inputValue('#sql'));
    if (!expected.test(answer)) problems.push(question + ' ' + answer);
  }
}

// Selecting a saved question must execute its displayed SQL without a translation request.
const saved = await page.$$eval('#saved option', options =>
  options.filter(o => o.value).map(o => ({ question: o.text, sql: o.value })));
const mapCounts = [443, 2, 1104, 82, 123, 7];
const summaries = [
  '3523', '736', '2608', '559', '1048', '2840.06',
  '119.48', '251', '260', '253', /^A05-01  55\.681/, /^D12-B-03  2\.816/,
  '7', '96', '13', '12451', '8', '2',
  '%  85.9\nmol%  85.2\nvol%  79.58', '21.5', '1627', '49', '32', '1817',
];
if (saved.length !== 30 || new Set(saved.map(q => q.sql)).size !== 30) problems.push('Expected 30 distinct saved queries');
const checkLocal = request => {
  if (new URL(request.url()).pathname === '/mcp') problems.push('Saved query called MCP');
};
page.on('request', checkLocal);
if (canTranslate) await page.fill('#question', 'Unsent draft');
for (const [i, {question, sql}] of saved.entries()) {
  await page.selectOption('#saved', { label: question });
  await page.waitForFunction(() => !document.querySelector('#saved').disabled, null, { timeout: 60000 });
  if (await page.inputValue('#sql') !== sql || await page.textContent('#savedTitle') !== question ||
      await page.isVisible('#result.error')) problems.push(question + ' failed to load or run');
  if (i < mapCounts.length) {
    const count = await page.evaluate(q => window.__nlog.layers['Query: ' + q]?.features, question);
    if (count !== mapCounts[i]) problems.push(question + ' mapped ' + count);
  } else {
    const expected = summaries[i - mapCounts.length];
    const actual = (await page.textContent('#summary')).split('\n').slice(1).join('\n');
    if (!await page.isVisible('#summary') || !(expected instanceof RegExp ? expected.test(actual) : actual === expected))
      problems.push(question + ' returned ' + actual);
  }
}
page.off('request', checkLocal);
if (canTranslate && await page.inputValue('#question') !== 'Unsent draft') problems.push('Saved query replaced a draft');
await page.fill('#sql', 'SELECT 1');
if (await page.inputValue('#saved')) problems.push('Editing SQL retained the saved selection');
console.log('Checked', saved.length, 'saved questions');

// Run every preset once; each must return rows and draw within the feature limit.
const presets = await page.$$eval('#preset option', (os) => os.map((o) => o.value).filter((v) => v !== 'Custom SQL'));
for (const p of presets) {
  await page.selectOption('#preset', p);
  await page.click('#run');
  await page.waitForFunction(() => !document.querySelector('#run').disabled, null, { timeout: 120000 });
  const layer = await page.evaluate((title) => window.__nlog.layers[title], `Query: ${p}`);
  if (!layer?.features) problems.push(`preset "${p}": no features`);
  if (layer?.exceeded) problems.push(`preset "${p}": exceeded the 3D feature limit`);
  const result = await page.textContent('#result');
  console.log(`preset "${p}": ${result}`);
  if (await page.$('#result.error')) problems.push(`preset "${p}": ${result}`);
  // Gas samples without a depth have z = NULL and must be reported, not drawn at the surface.
  if (/methane/.test(p) && !/ 642 rows without lon\/lat\/z not drawn\.$/.test(result)) problems.push(`gas preset: "${result}"`);
}

// A preset switched while its query runs must not relabel the result.
const [pa, pb] = presets;
await page.selectOption('#preset', pa);
await page.evaluate((b) => {
  document.querySelector('#run').click();
  const s = document.querySelector('#preset');
  s.value = b;
  s.dispatchEvent(new Event('change'));
}, pb);
await page.waitForFunction(() => !document.querySelector('#run').disabled, null, { timeout: 120000 });
const titles = await page.evaluate(() => document.getElementById('scene').map.layers.map((l) => l.title).filter((t) => t.startsWith('Query:')).toArray());
console.log(`preset switched mid-query: layers ${JSON.stringify(titles)}`);
if (titles.length !== 1 || titles[0] !== `Query: ${pa}`) problems.push(`mid-query preset switch: layers ${JSON.stringify(titles)}`);

// Custom SQL: clashing field names ("x y", x_y, __oid) must still draw, and a row without lon/lat
// must be reported, not silently dropped.
await page.fill('#sql', `SELECT 1 AS "x y", 2 AS x_y, 3 AS __oid, lon, lat, z FROM (SELECT * FROM station LIMIT 3)
UNION ALL SELECT 1, 2, 3, NULL, NULL, 0 UNION ALL SELECT 1, 2, 3, 4.9, 52.5, NULL`);
await page.click('#run');
await page.waitForFunction(() => window.__nlog.layers['Query: Custom SQL'] || document.querySelector('#result.error'),
  null, { timeout: 60000 });
const custom = await page.textContent('#result');
console.log(`custom SQL: ${custom}`);
if (!/^3 rows .* 2 rows without lon\/lat\/z not drawn\.$/.test(custom)) problems.push(`custom SQL: unexpected "${custom}"`);

// An empty query must clear the previous result and stay cleared after a redraw (exaggeration below).
await page.fill('#sql', 'SELECT lon, lat, z FROM station WHERE FALSE');
// Clear the result in the same turn as an exaggeration redraw, before track() resolves.
await page.evaluate(() => {
  document.querySelector('#exag').dispatchEvent(new Event('change'));
  document.querySelector('#run').click();
});
await page.waitForFunction(() => !document.querySelector('#run').disabled, null, { timeout: 60000 });
const queryLayers = () => page.evaluate(() =>
  document.getElementById('scene').map.layers.filter((l) => l.title.startsWith('Query:')).length);
const empty = await page.textContent('#result');
console.log(`empty query: ${empty}`);
if (!/^0 rows /.test(empty) || (await queryLayers()) !== 0) problems.push(`empty query: "${empty}", ${await queryLayers()} query layers left`);

// Exaggeration 5x -> 10x must double the z of the drawn well paths (bottom of the first path).
const pathZ = () => page.evaluate(() => {
  const l = document.getElementById('scene').map.layers.find((x) => x.title === 'Well paths');
  return l.source.getItemAt(0).geometry.paths[0].at(-1)[2];
});
const z5 = await pathZ();
await page.evaluate(() => {
  const s = document.querySelector('#exag');
  s.value = '10';
  s.dispatchEvent(new Event('change'));
});
await page.waitForFunction((z) => {
  const l = document.getElementById('scene').map.layers.find((x) => x.title === 'Well paths');
  const g = l?.source.getItemAt(0);
  return g && Math.abs(g.geometry.paths[0].at(-1)[2] - 2 * z) < 0.01;
}, z5, { timeout: 60000 }).catch(() => problems.push(`exaggeration: first path bottom z did not double from ${z5}`));
console.log(`exaggeration: first path bottom z ${z5} at 5x -> ${await pathZ()} at 10x`);
const afterExag = await page.textContent('#result');
if (await page.evaluate(() => Object.keys(window.__nlog.layers).some(t => t.startsWith('Query:')))) {
  problems.push('Removed query returned to layer diagnostics after redraw');
}
if (afterExag !== empty || (await queryLayers()) !== 0) problems.push(`after exaggeration the empty result became "${afterExag}"`);

// Theme: dark must switch the widgets (calcite-mode-dark), the basemap and the well colour, and persist.
await page.selectOption('#theme', 'dark');
await page.waitForTimeout(1000);
await page.waitForFunction(() => !document.getElementById('scene').view.updating, null, { timeout: 60000 });
const dark = await page.evaluate(() => {
  const map = document.getElementById('scene').map;
  return {
    credits: document.querySelector('footer').textContent,
    bodyDark: document.body.classList.contains('calcite-mode-dark'),
    tiles: map.basemap.baseLayers.getItemAt(0).urlTemplate,
    pathColor: map.layers.find((l) => l.title === 'Well paths').renderer.symbol.symbolLayers.getItemAt(0).material.color.toRgb(),
    saved: localStorage.getItem('nlog-theme'),
    atmosphere: document.getElementById('scene').view.environment.atmosphereEnabled,
  };
});
console.log('dark theme:', JSON.stringify(dark));
if (!dark.credits.includes('Esri, HERE, Garmin, GIS user community, © OpenStreetMap contributors'))
  problems.push('Missing dark basemap credit');
if (!dark.bodyDark || !/World_Dark_Gray_Base/.test(dark.tiles) || dark.pathColor[0] < 150 || dark.saved !== 'dark' || dark.atmosphere) {
  problems.push(`dark theme not applied: ${JSON.stringify(dark)}`);
}
mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
await page.screenshot({ path: new URL('./out/app-dark.png', import.meta.url).pathname });
await page.selectOption('#theme', 'light');
await page.waitForTimeout(2000);

// Home button must move the camera without page errors.
await page.click('arcgis-home');
await page.waitForTimeout(3000);

const final = await page.evaluate(() => structuredClone(window.__nlog));
for (const [title, l] of Object.entries(final.layers)) {
  console.log(`layer "${title}": ${l.features} features, limit exceeded: ${l.exceeded}`);
  if (l.exceeded) problems.push(`layer "${title}" exceeds the 3D feature limit`);
  if (!l.features) problems.push(`layer "${title}" has no features`);
}
// The app treats the GeoServer (WFS) as optional: its failures are warnings, not test failures.
for (const e of final.errors) e.startsWith('wfs ') ? console.warn(`warning: ${e}`) : problems.push(e);
console.log('counts:', JSON.stringify(final.counts));

mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
await page.screenshot({ path: new URL('./out/app.png', import.meta.url).pathname });
await page.setViewportSize({ width: 390, height: 844 });
const fitsPhone = await page.evaluate(() => {
  const scene = document.querySelector('#scene');
  const panel = document.querySelector('#panel');
  return scene.clientWidth === innerWidth && scene.clientHeight > 0 &&
    panel.offsetTop >= scene.clientHeight && panel.scrollWidth <= panel.clientWidth &&
    (document.querySelector('#translation').open ? ['#ask', '#run'] : ['#run']).every(id => document.querySelector(id).offsetHeight >= 44);
});
if (!fitsPhone) problems.push('Phone layout must keep the map full width and both query buttons usable');
await browser.close();

if (problems.length) {
  console.error(`FAIL (${problems.length}):\n- ${[...new Set(problems)].join('\n- ')}`);
  process.exit(1);
}
console.log('PASS');
