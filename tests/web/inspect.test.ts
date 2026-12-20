import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RivFile } from '../../kits/kitgen/riv';
import type { CustomComponentSpec } from '../../src/contracts';
import { CustomRegistry, inspectRivComponent } from '../../src/modules/web/kit/inspect';
import { riveNode } from '../kits/rive-node';

const DIR = new URL('../../kits/components/', import.meta.url);
const bytes = (n: string) => new Uint8Array(readFileSync(new URL(n, DIR)));
const ratingSidecar: Partial<CustomComponentSpec> = {
  description: 'Row of five stars that turn gold to show a score from 0 to 5.',
  props: [
    { name: 'rating', type: 'number', bindable: true, description: 'Score from 0 to 5.' },
    { name: 'label', type: 'string', description: 'Caption left of the stars.' },
  ],
};

describe('inspectRivComponent on the real runtime', () => {
  it('Rating: types, bindable, aspect ratio, sidecar text', async () => {
    const file = await (await riveNode()).load(bytes('Rating.riv'));
    const [spec, ...rest] = inspectRivComponent(file, { sidecar: ratingSidecar });
    expect(rest).toEqual([]);
    expect(spec).toMatchObject({ name: 'Rating', artboard: 'Rating' });
    expect(spec!.props).toEqual([
      { name: 'rating', type: 'number', bindable: true, description: expect.stringContaining('Score') },
      { name: 'label', type: 'string', description: expect.stringContaining('Caption') },
    ].map((p) => expect.objectContaining(p)));
    expect(spec!.props.find((p) => p.name === 'label')!.bindable).toBeUndefined();
    expect(spec!.description).toContain('five stars');
    const ab = file.artboardByName('Rating');
    expect(spec!.aspectRatio).toBeCloseTo(ab.width / ab.height);
    expect(spec!.defaultHeight).toBe(ab.height);
    file.unref();
  });

  it('Gauge without sidecar: value is bindable by default, no description', async () => {
    const file = await (await riveNode()).load(bytes('Gauge.riv'));
    const [spec] = inspectRivComponent(file, { name: 'Gauge' });
    expect(spec!.props.map((p) => [p.name, p.type, p.bindable ?? false]).sort()).toEqual(
      [['label', 'string', false], ['unit', 'string', false], ['value', 'number', true]]);
    expect(spec!.description).toBeUndefined();
    file.unref();
  });

  it('sidecar marks another property bindable', async () => {
    const file = await (await riveNode()).load(bytes('Gauge.riv'));
    const [spec] = inspectRivComponent(file, { sidecar: { props: [{ name: 'unit', type: 'string', bindable: true, defaultValue: '%' }] } });
    expect(spec!.props.find((p) => p.name === 'unit')).toMatchObject({ type: 'string', bindable: true, defaultValue: '%' });
    file.unref();
  });

  it('enum property: values from the file', async () => {
    const file = await (await riveNode()).load(new Uint8Array(readFileSync(new URL('../../kits/blueprint.riv', import.meta.url))));
    const [spec] = inspectRivComponent(file, { name: 'Surface' });
    const variant = spec!.props.find((p) => p.name === 'variant')!;
    expect(variant.type).toBe('enum');
    expect(variant.enumValues).toEqual(expect.arrayContaining(['card', 'clear']));
    file.unref();
  });

  it('a file without such an artboard / view model: clear error', async () => {
    const file = await (await riveNode()).load(bytes('Gauge.riv'));
    expect(() => inspectRivComponent(file, { name: 'Nope' })).toThrow(/no artboard "Nope" with a default view model/);
    file.unref();
  });

  it('a file with an artboard but no view model: clear error', async () => {
    const f = new RivFile();
    f.add('Backboard');
    f.add('Artboard', { name: 'Plain', width: 100, height: 50 });
    const file = await (await riveNode()).load(f.bytes());
    expect(() => inspectRivComponent(file)).toThrow(/no artboard with a default view model/);
    file.unref();
  });

  it('registry keeps the file by component name', async () => {
    const file = await (await riveNode()).load(bytes('Rating.riv'));
    const reg = new CustomRegistry();
    reg.add(file);
    expect(reg.get('Rating')!.file).toBe(file);
    expect(reg.specs().map((s) => s.name)).toEqual(['Rating']);
    expect(reg.get('Gauge')).toBeUndefined();
    file.unref();
  });
});
