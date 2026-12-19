# Kit Design Systems: Reference

Three reference design systems, one per kit: `atelier/`, `blueprint/`, `hardware/`.

- `README.md`, `tokens.json` — the complete system: motion law, materials, colors, typography, sizing.
- `objects/<Object>.md` — per-object specification: `Surface`, `Text`, `Number`, `Button`, `Slider`, `LineChart`,
  plus `Dashboard` (how they sit together on a single screen).
- `showcase/index.html` — the "Six Objects" showcase page: visual and motion reference. Opens offline (`file://`), with all
  assets colocated. Objects live in `#c-surface`, `#c-text`, `#c-number`, `#c-button`, `#c-slider`, `#c-chart`.

The "Liveliness" slider on the page is a prototype control. Inside a kit, liveliness is always 100% and is not exposed to the user.

The remaining KIT.md primitives (`Input`, `Select`, `Toggle`, `Tab`, `Tag`, `Progress`, etc.) are not drawn separately in the reference.
They are drawn in the same visual language, inheriting material, outline, shadow, typography, and motion from the nearest reference object
(e.g., text input like `Surface` in `inset` mode, tab like `Button` in tab mode).

Fonts on the showcase pages carry their own licenses (`LICENSE-*.txt` alongside them, OFL).
