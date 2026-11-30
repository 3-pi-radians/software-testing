// Summarises reports/results.json into per-project / per-suite pass-fail tables
// and writes reports/summary.json (consumed by the project report).
import fs from 'node:fs';

const res = JSON.parse(fs.readFileSync(new URL('../reports/results.json', import.meta.url)));
const rows = [];
function walk(suite, file) {
  for (const s of suite.suites || []) walk(s, file || s.file);
  for (const spec of suite.specs || []) {
    for (const t of spec.tests) {
      const last = t.results[t.results.length - 1] || {};
      const err = (last.errors?.[0]?.message || last.error?.message || '').replace(/\u001b\[[0-9;]*m/g, '');
      rows.push({
        project: t.projectName,
        file: (spec.file || file || '').replace(/^.*tests\//, ''),
        title: spec.title,
        id: (spec.title.match(/TC-[A-Z]+(?:-API)?-\d+(?:\.\d+)?/) || [''])[0],
        status: t.status === 'expected' ? 'passed' : t.status === 'skipped' ? 'skipped' : t.status === 'flaky' ? 'flaky' : 'failed',
        durationMs: last.duration ?? 0,
        error: err.split('\n').slice(0, 4).join(' ').slice(0, 300),
      });
    }
  }
}
walk(res);

const tally = (list) => list.reduce((a, r) => ((a[r.status] = (a[r.status] || 0) + 1), a), { passed: 0, failed: 0 });
const by = (key) => Object.fromEntries([...new Set(rows.map((r) => r[key]))].map((k) => [k, tally(rows.filter((r) => r[key] === k))]));

const summary = {
  generatedAt: new Date().toISOString(),
  totals: tally(rows),
  durationMs: res.stats?.duration,
  byProject: by('project'),
  byFile: by('file'),
  tests: rows,
};
fs.writeFileSync(new URL('../reports/summary.json', import.meta.url), JSON.stringify(summary, null, 2));

const pct = (t) => `${((100 * t.passed) / (t.passed + t.failed || 1)).toFixed(1)}%`;
console.log(`TOTAL  ${summary.totals.passed} passed / ${summary.totals.failed} failed  (${pct(summary.totals)} pass)`);
for (const [k, v] of Object.entries(summary.byProject)) console.log(`  ${k.padEnd(10)} ${v.passed} / ${v.failed}  ${pct(v)}`);
console.log('By file:');
for (const [k, v] of Object.entries(summary.byFile)) console.log(`  ${k.padEnd(32)} ${v.passed} / ${v.failed}`);
console.log('Failures:');
for (const r of rows.filter((r) => r.status !== 'passed')) console.log(`  [${r.project}] ${r.title}\n      ${r.error.slice(0, 160)}`);
