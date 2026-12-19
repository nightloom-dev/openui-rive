import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

// AC-24: сборка npm-пакета (build:lib) и использование результата так, как это сделает потребитель.
const root = path.resolve(import.meta.dirname, '../..');
const lib = path.join(root, 'dist-lib');
const consumer = path.join(root, '.longhaul/tmp/pkg-consumer'); // внутри пакета: self-reference по имени работает
const PROGRAM = [
  'root = Stack([title, card])',
  'title = TextContent("Hello", "large-heavy")',
  'card = Card([CardHeader("Order", "test"), TextContent("Body")])',
  '',
].join('\n');

const CONSUMER = `import { createCore } from 'openui-rive';
import type { Core, CoreOptions, HostEvent, Kit, Scene, SceneNode } from 'openui-rive';

const opts: CoreOptions = { ghosts: true };
const core: Core = createCore(opts);
core.push('root = Stack([])');
core.end();
const scene: Scene = core.layout(600);
const first: SceneNode | undefined = scene.nodes[0];
const ev: HostEvent = { type: 'click', key: first?.key ?? '' };
core.dispatch(ev);
const kit: Kit | undefined = undefined;
if (kit) core.setKit(kit);
`;

const tsc = (resolution: string) => {
  const args = `--ignoreConfig --noEmit --strict --target es2022 --module ${resolution === 'bundler' ? 'esnext' : resolution} --moduleResolution ${resolution} --types node`;
  execSync(`npx tsc ${args} index.ts`, { cwd: consumer, stdio: 'pipe' });
};

describe('npm package (AC-24)', () => {
  beforeAll(() => {
    execSync('npm run build:lib', { cwd: root, stdio: 'pipe' });
    fs.mkdirSync(consumer, { recursive: true });
    fs.writeFileSync(path.join(consumer, 'index.ts'), CONSUMER);
  }, 120_000);

  it('import by package name: createCore renders a 3-line program into a valid scene', async () => {
    // имя не литералом: tsc не резолвит пакет (dist-lib нет на чистом клоне), в рантайме импорт тот же
    const mod = (await import('openui-rive' as string)) as typeof import('../../src/index.js');
    expect(typeof mod.createCore).toBe('function');
    const core = mod.createCore();
    core.push(PROGRAM);
    core.end();
    const scene = core.layout(600);
    expect(scene.nodes.length).toBeGreaterThan(0);
    expect(mod.sceneProblems(scene)).toEqual([]);
  });

  it('types resolve for a consumer under node16 and bundler resolution', () => {
    tsc('node16');
    tsc('bundler');
  }, 120_000);

  it('ships types next to the bundle, without react', () => {
    expect(fs.readFileSync(path.join(lib, 'index.d.ts'), 'utf8')).toContain('createCore');
    expect(fs.readFileSync(path.join(lib, 'index.js'), 'utf8')).not.toMatch(/\breact(-dom)?\b/i);
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { types: string; exports: Record<string, Record<string, string>> };
    for (const f of [pkg.types, pkg.exports['.']!.types!, pkg.exports['.']!.import!]) expect(fs.existsSync(path.join(root, f)), f).toBe(true);
    expect(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).not.toMatch(/"react(-dom)?"/);
  });
  it('openui-rive/web is a second entry with Rive as an optional peer; "." pulls neither Rive nor the web module (ADR-0015)', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
      exports: Record<string, Record<string, string>>; peerDependencies: Record<string, string>;
      peerDependenciesMeta: Record<string, { optional: boolean }>; sideEffects: string[];
    };
    for (const f of Object.values(pkg.exports['./web']!)) expect(fs.existsSync(path.join(root, f)), f).toBe(true);
    expect(pkg.peerDependencies['@rive-app/webgl2-advanced']).toBeDefined();
    expect(pkg.peerDependenciesMeta['@rive-app/webgl2-advanced']!.optional).toBe(true);
    expect(pkg.sideEffects).toContain('./dist-lib/web.js'); // registers <openui-rive>
    // "." and every chunk it imports, however deep
    const seen = new Set<string>();
    const walk = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const code = fs.readFileSync(path.join(lib, file), 'utf8');
      expect(code, file).not.toMatch(/webgl2-advanced|createHost|customElements|kit-default/);
      for (const m of code.matchAll(/from\s*"\.\/([^"]+)"/g)) walk(m[1]!);
    };
    walk('index.js');
    // web.js loads the runtime and the built-in kit lazily, not at import
    const web = fs.readFileSync(path.join(lib, 'web.js'), 'utf8');
    expect(web).not.toMatch(/^import[^\n]*(webgl2-advanced|kit-default)/m);
    expect(fs.readFileSync(path.join(lib, 'web.d.ts'), 'utf8')).toContain('mount');
  });
});
