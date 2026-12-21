// Blueprint's own drawing of primitives (ADR-0021 p.3), one file per family: `Theme.draw` of the blueprint theme.
import type { Overrides } from '../../draw.ts';
import { dashes, withPulse } from '../../pulse.ts';
import { controls } from './controls.ts';
import { fields } from './fields.ts';
import { materials } from './materials.ts';
import { values } from './values.ts';

export const blueprint: Overrides = { ...materials, ...controls, ...values, ...fields,
  Surface: withPulse(materials.Surface!, dashes, 0) };
