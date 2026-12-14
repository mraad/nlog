// Run from repo root while the viewer is served. Use the viewer's locked WASM connection.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const cases = readFileSync('tools/nlog_cases.tsv', 'utf8').trim().split('\n').slice(1).map(line => {
  const [category, question, reference] = line.split('\t');
  return { category, question, reference };
});
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:8765/style.css');
  await page.evaluate(async () => {
    const { openDb, cappedQuery, isMap } = await import('/db.js');
    const db = await openDb();
    window.query = async (sql) => db.query(cappedQuery(sql));
    window.isMap = isMap;
  });
  const query = (sql, fields) => page.evaluate(async ({ sql, fields }) => {
    const rows = await window.query(sql);
    if (fields === undefined && window.isMap(rows.columns)) fields = rows.columns;
    const keys = fields ?? rows.columns;
    if (fields && fields.some(k => !rows.columns.includes(k))) return null;
    const values = rows.map(row => JSON.stringify(keys.map(k => {
      const v = row[k];
      return typeof v === 'number' ? Number(v.toPrecision(9)) : v;
    }))).sort();
    return { fields, values };
  }, { sql, fields });
  for (const c of cases) {
    const reference = await query(c.reference);
    c.fields = reference.fields ?? null;
    c.expected = reference.values;
    assert.ok(c.expected?.length);
  }
  for (const model of process.argv.slice(2)) {
    const answers = readFileSync(`tools/out/${model}.jsonl`, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    assert.equal(answers.length, cases.length);
    for (const [i, a] of answers.entries()) {
      const c = cases[i];
      assert.equal(a.question, c.question);
      a.category = c.category;
      a.expected = c.fields ? c.expected.length : c.expected;
      if (a.sql) {
        try {
          const actual = (await query(a.sql, c.fields))?.values;
          a.match = JSON.stringify(actual) === JSON.stringify(c.expected);
          a.actual = !actual ? 'missing map columns' : c.fields || actual.length > 10 ? actual.length : actual;
        } catch (error) {
          a.error = error.message.slice(0, 400);
        }
      }
      if (a.answer === a.sql) delete a.answer;
    }
    console.log(model, answers.filter(a => a.match).length, 'matched,', answers.filter(a => a.error).length, 'errors');
    writeFileSync(`tools/out/${model}.json`, JSON.stringify(answers, null, 2) + '\n');
  }
} finally {
  await browser.close();
}
