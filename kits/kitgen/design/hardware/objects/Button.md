# Button

A rigid mechanical key in three variants (light `primary`, dark `secondary`, flush `ghost`) plus two modes: a two-position toggle lever and interlocked range-selector tabs.

```js
Hardware.Button(el, { variant: 'primary', sheen: true, icon: 'spark' });   // 'primary' | 'secondary' | 'ghost'
Hardware.Button(el, { variant: 'ghost', size: 'sm', magnetic: false });

// toggle lever: a Button mode
var sw = Hardware.Button(el, { mode: 'toggle', on: false, status: 'positive', onChange: function (on) { relay(on); } });
sw.set(true);          // programmatic; sw.set(true, true) suppresses onChange and impulse
sw.toggle();

// tabs: a container of buttons, active one has aria-pressed="true"
var tabs = Hardware.Tabs(group, { onChange: function (i) { chart.set(series[i]); } });
tabs.select(2);
```

Without script: `.hw-btn.hw-btn--primary` and siblings; the script adds travel, clicks, and the LED.

## Screen inputs

- A `button` element with a label and its own `click` handler.
- For a toggle: a `button` labeled with what it engages. The component sets `role="switch"` and maintains `aria-checked`.
- For tabs: a container with two or more `button` elements. `Hardware.Tabs` manages `aria-pressed` and invokes `onChange(index, button)`.
- `icon`: name of an icon from the system set, placed before the label.

## Rules

- One `primary` per screen: the primary action the screen exists for. It is light (`ink`); never tint keys with accent.
- `sheen: true` on at most one `primary` per screen: this is the armed key, with a breathing LED.
- `secondary` for sibling actions; `ghost` for cancel and module-header actions. `ghost` sits flush with the panel with 1.2 px travel.
- Use a toggle lever for durable on/off states: sound, relay, display mode. One-shot actions use a key.
- Tabs must use `Hardware.Tabs`; standalone neighboring keys lack mechanical interlock.
- Height is 40 px; in module headers and tab bays use `size: 'sm'` (32 px). Leave 3 px below keys for the side wall.
- Label: verb + object, no trailing period: "Save scenario". Show outcomes with a tag: "Saved in this browser".
- Set `magnetic: false` for keys in dense grids to keep static CSS press styling.
- Toggle `onChange` fires once the lever crosses dead center, 60–80 ms after press. For browser APIs gated on user gestures (such as WebAudio), prime them on `pointerup` and `click`.

## Keyboard

Keys and toggle levers activate on Enter and Space. Inside tabs, each key is a standard focusable button in tab order.

## Four states

| | |
| --- | --- |
| Rest | Cap held against the upper stop by its return spring. LED is off; on a `sheen` key it breathes every 2.4 s at half brightness. On an engaged toggle, the status LED breathes. |
| Cursor | Within 80 px the key LED warms up to 42% at the edge. On hover it reaches 55% as the lamp glints across the cap. The key itself never shifts. |
| Event | Press: cap travels down 2.6 px in 42 ms, bottoms out with a 0.25 px rebound, side wall and shadow collapse, and the LED burns full. Even a quick tap completes full travel to the stop. Release: returns to the upper stop with matching rebound, LED fades over 160 ms, and an impulse of power 0.45 enters the bus. Click sounds fire on stop impact. |
| Birth | `button.pop(delay)`: the key appears depressed with its LED lit, then releases upward. |

Toggle lever: pressing pushes the lever off its stop. Before center it resists against the spring; past dead center the spring throws it across to the far stop in 80 ms with an 8% rebound. The lever can also be dragged by hand; releasing before center drops it back.

Tabs: the pressed key bottoms out and latches 2 px below the top, releasing the previously latched key back up to its upper stop. The active key's LED glows `accent`.

Under Reduce Motion, keys snap straight to their pressed position, and levers and tabs switch immediately.
