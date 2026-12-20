// Conformance report page: imports tests/conformance/report.json statically so the displayed summary always matches the file.
import report from '../../tests/conformance/report.json';
import fuzz from '../../tests/core/fuzz-report.json';
import { summarize, tally, type Report } from './summary';

const sum = summarize(report as Report);
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
const ok = (t: { pass: number; total: number; clean?: boolean } | null) => (t && t.pass === t.total && t.clean !== false ? 'ok' : 'bad');

for (const [id, label, t] of [['l1', 'L1', sum.l1], ['l2', 'L2', sum.l2]] as const) {
  q(id).textContent = tally(label, t);
  q(id).className = ok(t);
}
const cell = (text: string, className = '') => Object.assign(document.createElement('td'), { textContent: text, className });
for (const [id, rows] of [['groups', sum.groups], ['l2-groups', sum.l2Groups]] as const) {
  q(id).querySelector('tbody')!.replaceChildren(...rows.map((g) => {
    const tr = document.createElement('tr');
    tr.append(cell(g.name), cell(`${g.pass}/${g.total}`, ok(g)));
    return tr;
  }));
}
q('notes').textContent = sum.notes.length ? `${sum.notes.length} skipped: ${sum.notes.join('; ')}` : '';
q('failed').replaceChildren(...(sum.failed.length ? sum.failed : ['none']).map((id) => Object.assign(document.createElement('li'), { textContent: id })));
q('fuzz').textContent = `Fuzz: ${fuzz.checks.toLocaleString('en-US')} checks over ${fuzz.programs} programs, ${fuzz.violations.length} known violations (npm run fuzz, ${fuzz.date.slice(0, 10)})`;
document.body.dataset.ready = '1';
