import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { kitReload } from '../../vite.config.ts';

// Plugin hook against a fake dev server: a saved kits/*.riv sends `openui:kit`, nothing else does.
function serve() {
  const watcher = new EventEmitter();
  const sent: unknown[] = [];
  const plugin = kitReload() as { configureServer(s: object): void; apply: string };
  plugin.configureServer({ config: { root: '/repo' }, watcher, ws: { send: (m: unknown) => sent.push(m) } });
  return { watcher, sent, plugin };
}

describe('kitReload', () => {
  it('announces the saved kit by name', () => {
    const { watcher, sent } = serve();
    watcher.emit('change', '/repo/kits/hardware.riv');
    expect(sent).toEqual([{ type: 'custom', event: 'openui:kit', data: { name: 'hardware' } }]);
  });
  it('ignores other files and other folders', () => {
    const { watcher, sent } = serve();
    for (const f of ['/repo/kits/hardware.metrics.json', '/repo/kits/components/x.riv', '/repo/playground/hardware.riv']) watcher.emit('change', f);
    expect(sent).toEqual([]);
  });
  it('is dev-only', () => expect(serve().plugin.apply).toBe('serve'));
});
