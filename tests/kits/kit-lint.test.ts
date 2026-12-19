import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KIT_PRIMITIVES } from '../../src/contracts/index.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasCyrillic, isFullKit, lintManifest, parseKitMd, STREAM_FIELDS, TOKEN_FIELDS, type Manifest } from '../../kits/kit-lint.ts';

const contract = parseKitMd(readFileSync(new URL('../../kits/KIT.md', import.meta.url), 'utf8'));
const library = Object.keys((JSON.parse(readFileSync(new URL('../../spec/openui-library.json', import.meta.url), 'utf8')) as { components: object }).components);

/** A manifest that satisfies the contract exactly. */
function fullManifest(): Manifest {
  const artboards: Manifest['artboards'] = {};
  for (const [name, spec] of Object.entries(contract)) {
    const props: Record<string, string> = { ...spec.props, enter: 'trigger', exit: 'trigger' };
    if (spec.interactive) for (const b of ['hover', 'pressed', 'focused', 'disabled']) props[b] = 'boolean';
    artboards[name] = { vm: `${name}VM`, sm: 'SM', props };
  }
  return { artboards, tokens: Object.fromEntries(TOKEN_FIELDS.map((f) => [f, 'number'])), stream: { ...STREAM_FIELDS } };
}

describe('KIT.md', () => {
  it('lists all 21 primitives with KIT.md contract props', () => {
    expect(Object.keys(contract)).toHaveLength(21);
    expect(Object.keys(contract).sort()).toEqual([...KIT_PRIMITIVES].sort());
    expect(contract.Surface?.props).toEqual({ variant: 'enum', tone: 'enum' });
    expect(contract.Surface?.enums).toEqual({ variant: ['card', 'panel', 'inset', 'modal', 'header', 'clear'],
      tone: ['neutral', 'accent', 'positive', 'negative', 'warning'] });
    expect(contract.Button?.interactive).toBe(true);
    expect(contract.Surface?.interactive).toBe(false);
  });
});

describe('lintManifest', () => {
  it('chart1…chart6 in Tokens: colors, all six or none', () => {
    const m = fullManifest();
    expect(lintManifest(m, contract, true, library)).toEqual([]);
    for (let i = 1; i <= 6; i++) m.tokens![`chart${i}`] = 'color';
    expect(lintManifest(m, contract, true, library)).toEqual([]);
    m.tokens!.chart1 = 'number';
    expect(lintManifest(m, contract, true, library)).toEqual(['Tokens: chart1 must be color, found number']);
    m.tokens!.chart1 = 'color';
    delete m.tokens!.chart6;
    expect(lintManifest(m, contract, true, library)).toEqual(['Tokens: chart colors must be all of chart1…chart6 or none']);
  });

  it('the bent Slider: Tokens slider… typed, all or none; Slider.bent a boolean where present', () => {
    const m = fullManifest();
    const look = { sliderTrack: 'color', sliderFill: 'color', sliderTick: 'color', sliderKnob: 'color', sliderInk: 'color',
      sliderLine: 'number', sliderKnobW: 'number', sliderKnobH: 'number' };
    Object.assign(m.tokens!, look);
    m.artboards.Slider!.props!.bent = 'boolean';
    expect(lintManifest(m, contract, true, library)).toEqual([]);
    m.tokens!.sliderLine = 'color';
    m.artboards.Slider!.props!.bent = 'number';
    expect(lintManifest(m, contract, true, library)).toEqual(['artboard Slider: property bent must be boolean, found number',
      'Tokens: sliderLine must be number, found color']);
    m.tokens!.sliderLine = 'number';
    m.artboards.Slider!.props!.bent = 'boolean';
    delete m.tokens!.sliderInk;
    expect(lintManifest(m, contract, true, library)).toEqual([`Tokens: slider fields must be all of ${Object.keys(look).join(', ')} or none`]);
  });

  it('requires Stream in full mode, types the telemetry props where present', () => {
    const m = fullManifest();
    delete m.stream!.tokenRate;
    expect(lintManifest(m, contract, true, library)).toEqual(['Stream: missing number field tokenRate']);
    expect(lintManifest(m, contract, false, library)).toEqual([]);
    const n = fullManifest();
    n.artboards.Text!.props!.patched = 'boolean';
    n.stream!.phase = 'string';
    expect(lintManifest(n, contract, false, library)).toEqual([
      'artboard Text: property patched must be trigger, found boolean', 'Stream: field phase must be enum, found string']);
  });

  it('checks the Stream.phase values when the manifest lists them', () => {
    const m = fullManifest();
    expect(lintManifest(m, contract, true, library)).toEqual([]);
    m.streamPhases = ['idle', 'streaming', 'stalled', 'settled', 'error'];
    expect(lintManifest(m, contract, true, library)).toEqual([]);
    m.streamPhases = ['idle', 'busy', 'settled', 'error'];
    expect(lintManifest(m, contract, true, library)).toEqual([
      'Stream: phase values must be idle, streaming, stalled, settled, error, found idle, busy, settled, error']);
  });

  it('accepts a complete kit', () => {
    expect(lintManifest(fullManifest(), contract, true, library)).toEqual([]);
  });

  it('names the missing artboard in full mode, allows it in theme mode', () => {
    const m = fullManifest();
    delete m.artboards.Slider;
    expect(lintManifest(m, contract, true, library)).toEqual(['missing artboard Slider']);
    expect(lintManifest(m, contract, false, library)).toEqual([]);
  });

  it('names a missing property and a wrong view model', () => {
    const m = fullManifest();
    delete m.artboards.Button!.props!.label;
    m.artboards.Text!.vm = 'TextViewModel';
    const errors = lintManifest(m, contract, false, library);
    expect(errors).toContain('artboard Button: missing property label (string)');
    expect(errors).toContain('artboard Text: view model must be TextVM, found TextViewModel');
  });

  it('requires interactive booleans and enter/exit triggers', () => {
    const m = fullManifest();
    delete m.artboards.Button!.props!.hover;
    delete m.artboards.Surface!.props!.exit;
    const errors = lintManifest(m, contract, false, library);
    expect(errors).toContain('artboard Button: missing property hover (boolean)');
    expect(errors).toContain('artboard Surface: missing property exit (trigger)');
  });

  it('flags a wrong property type and missing Tokens', () => {
    const m = fullManifest();
    m.artboards.Number!.props!.value = 'string';
    delete m.tokens!.radius;
    const errors = lintManifest(m, contract, true, library);
    expect(errors).toContain('artboard Number: property value must be number, found string');
    expect(errors).toContain('Tokens: missing number field radius');
  });

  it('treats an unknown artboard as an error, but allows Backdrop and Overlay', () => {
    const m = fullManifest();
    m.artboards.Gizmo = { vm: 'GizmoVM', sm: 'SM', props: {} };
    m.artboards.Backdrop = {};
    m.artboards.Overlay = {};
    m.artboards.Card = {}; // a real OpenUI library component
    expect(lintManifest(m, contract, false, library)).toEqual(['unknown artboard Gizmo (not a primitive or an OpenUI library component)']);
  });
});

describe('optional artboard Icon', () => {
  const icon = { vm: 'IconVM', sm: 'SM', props: { name: 'string', tone: 'enum', size: 'number', enter: 'trigger', exit: 'trigger' } };

  it('is not required in full mode', () => {
    expect(fullManifest().artboards.Icon).toBeUndefined();
    expect(lintManifest(fullManifest(), contract, true, library)).toEqual([]);
  });

  it('is accepted when its props are right', () => {
    const m = fullManifest();
    m.artboards.Icon = icon;
    expect(lintManifest(m, contract, true, library)).toEqual([]);
  });

  it('is checked when present: a wrong prop type and a missing prop are errors', () => {
    const m = fullManifest();
    m.artboards.Icon = { ...icon, props: { name: 'number', tone: 'enum', enter: 'trigger', exit: 'trigger' } };
    expect(lintManifest(m, contract, true, library)).toEqual([
      'artboard Icon: property name must be string, found number',
      'artboard Icon: missing property size (number)',
    ]);
  });

  it('flags a foreign view model and a missing name property', () => {
    const m = fullManifest();
    m.artboards.Icon = { ...icon, vm: 'GlyphVM', props: { tone: 'enum', size: 'number', enter: 'trigger', exit: 'trigger' } };
    expect(lintManifest(m, contract, true, library)).toEqual([
      'artboard Icon: view model must be IconVM, found GlyphVM',
      'artboard Icon: missing property name (string)',
    ]);
  });
});

describe('CLI', () => {
  // A copy of kits/ in a directory with a space and non-ASCII characters (URL.pathname would percent-encode both).
  let root: string;
  let dir: string;
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'kit lint '));
    dir = join(root, 'kits é');
    mkdirSync(dir);
    mkdirSync(join(root, 'spec'));
    for (const f of ['kit-lint.ts', 'KIT.md']) copyFileSync(new URL(`../../kits/${f}`, import.meta.url), join(dir, f));
    copyFileSync(new URL('../../spec/openui-library.json', import.meta.url), join(root, 'spec', 'openui-library.json'));
    writeFileSync(join(dir, 'retro.riv'), '');
    writeFileSync(join(dir, 'retro.manifest.json'), '{ not json');
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const run = () => spawnSync('node', [join(dir, 'kit-lint.ts')], { encoding: 'utf8' });

  it('finds kits in a path with spaces and non-ASCII, and reports invalid JSON without a stack trace', () => {
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('retro.riv: invalid JSON');
    expect(r.stderr).not.toMatch(/SyntaxError|\n\s+at /);
  });
});

describe('isFullKit', () => {
  it('picks full mode by file name', () => {
    expect(isFullKit('kits/blueprint.riv')).toBe(true);
    expect(isFullKit('/abs/kits/blueprint.riv')).toBe(true);
    expect(isFullKit('kits/retro.riv')).toBe(false);
  });

  it('reports a malformed manifest without throwing', () => {
    expect(lintManifest({} as Manifest, contract, false, library)).toEqual(['malformed manifest: "artboards" object is required']);
  });
});

describe('hasCyrillic', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-cyr '));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const write = (name: string, chars: string[]) => {
    const p = join(dir, name);
    writeFileSync(p, JSON.stringify({ advances: Object.fromEntries(chars.map((c) => [c, 500])) }));
    return p;
  };
  const cyr = ['\u0401', '\u0451', ...Array.from({ length: 0x40 }, (_, i) => String.fromCodePoint(0x410 + i))];

  it('true with all of Russian Cyrillic or without a metrics file, false when one letter is missing', () => {
    expect(hasCyrillic(write('full.json', ['a', ...cyr]))).toBe(true);
    expect(hasCyrillic(join(dir, 'none.json'))).toBe(true);
    expect(hasCyrillic(write('latin.json', ['a']))).toBe(false);
    expect(hasCyrillic(write('no-yo.json', ['a', ...cyr.filter((c) => c !== '\u0451')]))).toBe(false);
  });
});
