# Button

A soft key in three variants (ink `primary`, light `secondary`, bodiless `ghost`) plus a tab mode whose active pill flows like mercury.

```js
Atelier.Button(el, { variant: 'primary', sheen: true, icon: 'spark' });   // 'primary' | 'secondary' | 'ghost'
Atelier.Button(el, { variant: 'ghost', size: 'sm', magnetic: false });

// tabs: a container of buttons, active one has aria-pressed="true"
var tabs = Atelier.Tabs(group, { onChange: function (i) { chart.set(series[i]); } });
tabs.select(2);
```

Without script: `.at-btn.at-btn--primary` and siblings; the script adds the physics.

## Screen inputs

- A `button` element with a label and its own `click` handler.
- For tabs: a container with two or more `button` elements. `Atelier.Tabs` manages `aria-pressed` and invokes `onChange(index, button)`.
- `icon`: name of a live icon from the system set, placed before the label.

## Rules

- One `primary` per screen: the main action the screen exists for. It is ink-colored; never color buttons with accent.
- `sheen: true` on at most one `primary` per screen: that button also breathes.
- `secondary` for sibling actions; `ghost` for cancel and card-header actions.
- Tabs must use `Atelier.Tabs`; standalone `ghost` buttons with a gray fill do not count as tabs.
- Height is 40 px; in card headers and dense toolbars use `size: 'sm'` (32 px).
- Label: verb + object, sentence case, no period: "Save scenario". Show the outcome in the status copy: "Saved in this browser".
- Set `magnetic: false` for closely packed buttons in a long row so they do not pull toward one another.

## Motion

- Cursor within 80 px: the key pulls toward it up to 5 px and stretches slightly in its direction.
- Under the cursor: tracks up to 4.5 px, while a pool of light moves across `primary`.
- Press: squashes 9% vertically. Release: rebounds with overshoot, an `accent` ring radiates from the contour over 0.56 s, and an impulse of power 0.45 enters the bus.
- A `primary` with `sheen` breathes by 1% and sweeps a silk highlight across every 7 s.
- Tabs: the leading edge of the pill arrives in 0.2 s, the trailing edge catches up over ~1 s and overshoots by 15 px; mid-flight the pill is nearly twice as wide and a third shorter. Labels invert to light precisely under the pill.
- `button.pop(delay)`: entrance for a newly generated button, popping from 55% scale with bounce.
- Under Reduce Motion, only shadow and color transitions remain; the tab pill snaps immediately.
