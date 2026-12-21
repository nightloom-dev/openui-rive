// AC-31: what the shelf shows for a component and says on a drop.
import { describe, expect, it } from 'vitest';
import { COMPONENT_SPECS } from '../../playground/components';
import { dropToast, pick, schemaText, signatureOf } from '../../playground/shelf';

const gauge = COMPONENT_SPECS.find((s) => s.name === 'Gauge')!;

describe('shelf', () => {
  it('has Gauge, Rating and StatusMascot', () => {
    expect(COMPONENT_SPECS.map((s) => s.name)).toEqual(['Gauge', 'Rating', 'StatusMascot']);
  });
  it('shows the view-model properties and the LibrarySpec signature', () => {
    expect(schemaText(gauge)).toContain('value: number (bindable) = 0');
    expect(schemaText(gauge)).toContain('unit: string = "%"');
    expect(signatureOf(gauge)).toContain('Gauge(value?: $binding<number>');
    for (const s of COMPONENT_SPECS) expect(signatureOf(s)).toMatch(new RegExp(`^${s.name}\\(`));
  });
  it('toasts the added components; no metrics file adds the base-metrics note', () => {
    expect(dropToast([gauge], true)).toBe('+1 component in LibrarySpec: Gauge');
    expect(dropToast([gauge], false)).toBe('+1 component in LibrarySpec: Gauge · using base metrics; drop .metrics.json for custom font');
    expect(dropToast(COMPONENT_SPECS, true)).toContain('+3 components');
  });
  it('picks a file by extension', () => {
    const f = (name: string) => ({ name }) as File;
    expect(pick([f('a.metrics.json'), f('a.riv')], '.riv')?.name).toBe('a.riv');
    expect(pick([f('a.png')], '.riv')).toBeUndefined();
  });
});
