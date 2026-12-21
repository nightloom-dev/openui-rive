// Atelier's own drawing of primitives (ADR-0021 p.3), one file per family: `Theme.draw` of the atelier theme.
import type { Overrides } from '../../draw.ts';
import { light, withPulse } from '../../pulse.ts';
import { controls } from './controls.ts';
import { fields } from './fields.ts';
import { materials } from './materials.ts';
import { values } from './values.ts';

export const atelier: Overrides = { ...materials, ...controls, ...values, ...fields,
  Surface: withPulse(materials.Surface!, light) };
