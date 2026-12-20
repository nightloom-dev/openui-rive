import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FONT } from '../../kits/kitgen/build.ts';
import { componentFiles, GAUGE, MASCOT, RATING } from '../../kits/kitgen/components.ts';
import { openArtboard, riveNode } from './rive-node.ts';

const DIR = new URL('../../kits/components/', import.meta.url);
const bytes = (name: string) => new Uint8Array(readFileSync(new URL(name, DIR)));
const types = (vm: { getProperties(): { name: string; type: string }[] }) =>
  Object.fromEntries(vm.getProperties().map((p) => [p.name, p.type]));

const press = (o: Awaited<ReturnType<typeof openArtboard>>, [x, y]: readonly [number, number]) => {
  o.sm.pointerDown(x, y, 1);
  o.sm.pointerUp(x, y, 1);
  o.step();
};

describe('kitgen smoke on the real runtime in Node', () => {
  it('blueprint Button: hover false, pointer move to the center, hover true', async () => {
    const rive = await riveNode();
    const o = await openArtboard(rive, bytes('../blueprint.riv'), 'Button');
    o.ab.width = 120;
    o.ab.height = 40;
    o.step();
    expect(o.vmi.boolean('hover').value).toBe(false);
    o.sm.pointerMove(60, 20, 1);
    o.step();
    expect(o.vmi.boolean('hover').value).toBe(true);
    o.dispose();
  });
});

describe('demo components', () => {
  it('componentFiles keys are plain paths, not percent-encoded', () => {
    const keys = [...componentFiles(new Uint8Array(readFileSync(FONT)), pathToFileURL('/tmp/a b/ä/')).keys()];
    expect(keys).toEqual(['Rating.riv', 'Rating.openui.json', 'Gauge.riv', 'Gauge.openui.json', 'StatusMascot.riv', 'StatusMascot.openui.json'].map((n) => `/tmp/a b/ä/${n}`));
  });

  it('Rating: view model, listeners, a press on dot i writes i', async () => {
    const rive = await riveNode();
    const o = await openArtboard(rive, bytes('Rating.riv'), 'Rating');
    expect(types(o.vm)).toMatchObject({ rating: 'number', label: 'string' });
    expect(rive.hasListeners(o.sm)).toBe(true);
    expect(o.vmi.number('rating').value).toBe(0);
    RATING.values.forEach((i, k) => {
      press(o, RATING.centers[k]!);
      expect(o.vmi.number('rating').value).toBe(i);
    });
    press(o, [4, 4]);
    press(o, [100, 24]); // the gap between dot 1 and dot 2
    press(o, [66, 24]); // between the label and dot 1
    expect(o.vmi.number('rating').value).toBe(5);
    o.dispose();
  });

  it('Rating: a value written from outside stays', async () => {
    const o = await openArtboard(await riveNode(), bytes('Rating.riv'), 'Rating');
    o.vmi.number('rating').value = 2;
    expect(o.vmi.number('rating').value).toBe(2);
    o.step();
    o.step();
    expect(o.vmi.number('rating').value).toBe(2);
    press(o, RATING.centers[3]!);
    expect(o.vmi.number('rating').value).toBe(4);
    o.vmi.string('label').value = 'Quality';
    expect(o.vmi.string('label').value).toBe('Quality');
    o.dispose();
  });

  it('Gauge: view model, listeners, five zones write 0/25/50/75/100', async () => {
    const rive = await riveNode();
    const o = await openArtboard(rive, bytes('Gauge.riv'), 'Gauge');
    expect(types(o.vm)).toMatchObject({ value: 'number', label: 'string', unit: 'string' });
    expect(rive.hasListeners(o.sm)).toBe(true);
    o.vmi.number('value').value = 40;
    o.step();
    for (const [k, v] of GAUGE.values.entries()) {
      press(o, GAUGE.centers[k]!);
      expect(o.vmi.number('value').value).toBe(v);
    }
    press(o, [100, 10]); // the header: no zone
    expect(o.vmi.number('value').value).toBe(100);
    o.vmi.number('value').value = 40;
    o.step();
    expect(o.vmi.number('value').value).toBe(40);
    for (const [prop, text] of [['label', 'Speed'], ['unit', 'km/h']] as const) {
      o.vmi.string(prop).value = text;
      expect(o.vmi.string(prop).value).toBe(text);
    }
    o.dispose();
  });

  it('StatusMascot: mood and focusField live in the VM and drive the look', async () => {
    const o = await openArtboard(await riveNode(), bytes('StatusMascot.riv'), 'StatusMascot');
    expect(types(o.vm)).toMatchObject({ mood: 'enumType', focusField: 'boolean' });
    const mood = o.vmi.enum('mood');
    expect(mood.value).toBe('idle');
    // The state machine enters the state of the new value (names of the keyed animations: k<object>-<value>).
    const settle = () => Array.from({ length: 12 }, () => {
      o.step();
      return Array.from({ length: o.sm.stateChangedCount() }, (_, i) => o.sm.stateChangedNameByIndex(i));
    }).flat();
    settle();
    const seen = new Set<string>();
    for (const m of MASCOT.moods.slice(1)) {
      mood.value = m;
      expect(mood.value).toBe(m);
      const entered = settle();
      expect(entered, m).toHaveLength(1);
      seen.add(entered[0]!);
    }
    expect(seen.size).toBe(3);
    o.vmi.boolean('focusField').value = true;
    expect(o.vmi.boolean('focusField').value).toBe(true);
    expect(settle()).toHaveLength(1);
    o.dispose();
  });

  it('files are what the generator writes now', () => {
    const files = componentFiles(readFileSync(FONT), DIR);
    expect(files.size).toBe(6);
    for (const [file, written] of files) expect(Buffer.from(readFileSync(file)).equals(Buffer.from(written)), file).toBe(true);
  });

  it('sidecars are JSON and name the view model properties', async () => {
    const rive = await riveNode();
    for (const name of ['Rating', 'Gauge', 'StatusMascot']) {
      const side = JSON.parse(readFileSync(new URL(`${name}.openui.json`, DIR), 'utf8'));
      const o = await openArtboard(rive, bytes(`${name}.riv`), name);
      expect(side.name).toBe(name);
      expect(side.artboard).toBe(name);
      expect(side.aspectRatio).toBeGreaterThan(0);
      expect(side.defaultHeight).toBeGreaterThan(0);
      expect(Array.isArray(side.props)).toBe(true);
      expect(side.props.map((p: { name: string }) => p.name).sort()).toEqual(Object.keys(types(o.vm)).sort());
      for (const p of side.props as { name: string; type: string; defaultValue: unknown; description: string }[]) {
        expect(p.type === 'enum' ? 'enumType' : p.type, p.name).toBe(types(o.vm)[p.name]);
        expect(typeof p.defaultValue, p.name).toBe(p.type === 'enum' ? 'string' : p.type);
        expect(p.description).not.toContain('\n');
      }
      o.dispose();
    }
  });
});
