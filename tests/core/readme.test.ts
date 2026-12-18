// README checks: no TODO placeholders, valid relative links, and core documentation sections present.
import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../..');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');

it('README has no TODO line', () => {
  expect(readme.split('\n').filter((l) => l.trim() === 'TODO')).toEqual([]);
});

it('README relative links exist', () => {
  const links = [...readme.matchAll(/\]\(([^)\s]+)\)/g)]
    .map((m) => m[1]!.split('#')[0]!)
    .filter((l) => l && !/^[a-z]+:/.test(l));
  expect(links.length).toBeGreaterThan(0);
  expect(links.filter((l) => !fs.existsSync(path.join(root, l)))).toEqual([]);
});

it('README covers quick start, kits, architecture, conformance, and limitations', () => {
  const items = [
    'npm i && npm run dev',
    'kits/KIT.md',
    'Unsupported components',
    '## Known Limitations',
    '(docs/media/hot-swap.gif)',
    '(docs/architecture.md)',
  ];
  for (const s of items) expect(readme).toContain(s);
  expect(readme.split('\n## Conformance')[1]!.split('\n## ')[0]).toContain('(tests/conformance/report.json)');
  expect(readme.split('## Architecture')[1]!.split('```')[1]!.trim().split('\n').length).toBeLessThanOrEqual(6);
});

it('KIT.md keeps the redrawn-primitive checklist', () => {
  expect(fs.readFileSync(path.join(root, 'kits/KIT.md'), 'utf8')).toContain('\n## Checking a redrawn primitive in the sandbox\n');
});
