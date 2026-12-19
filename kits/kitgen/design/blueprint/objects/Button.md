# Button

An outlined key in three variants (ink-filled `primary`, stroked `secondary`, borderless `ghost`) plus a tab mode whose selection frame stretches like an elastic band.

```js
Blueprint.Button(el, { variant: 'primary', sheen: true, icon: 'spark' });   // 'primary' | 'secondary' | 'ghost'
Blueprint.Button(el, { variant: 'ghost', size: 'sm', magnetic: false });

// tabs: a container of buttons, active one has aria-pressed="true"
var tabs = Blueprint.Tabs(group, { onChange: function (i) { chart.set(series[i]); } });
tabs.select(2);
```

Without script: `.bp-btn.bp-btn--primary` and siblings; the script adds the plotter pen.

## Screen inputs

- A `button` element with a label and its own `click` handler.
- For tabs: a container with two or more `button` elements. `Blueprint.Tabs` manages `aria-pressed` and invokes `onChange(index, button)`.
- `icon`: name of a live icon from the system set, placed before the label.
- Breathing room around the key: projection lines extend 10 px past the corners, and the contour pass runs 3 px outside.

## Rules

- One `primary` per screen: the primary action the screen exists for. Filled with `ink`, text in `on-ink`; never color buttons with accent.
- `sheen: true` on at most one `primary` per screen: the pen traces its contour once every 7 s.
- `secondary` for sibling actions; `ghost` for cancel and sheet-header actions.
- Tabs must use `Blueprint.Tabs`; standalone bordered `ghost` buttons do not count as tabs.
- Height is 40 px; in sheet headers and dense toolbars use `size: 'sm'` (32 px). Leave `space-4` between adjacent buttons so their projection lines do not collide.
- Label: verb + object, no trailing period: "Save scenario". Uppercase is applied by CSS. Show outcomes in status copy: "Saved in this browser".
- Labels may be updated via `textContent`; the overlay line layer re-attaches automatically.
- Disabled keys take a dashed `ink-faint` outline (hidden edge).

## Four states

- Rest: 1 px `line-strong` contour; `ghost` has no contour; `primary` is solid filled.
- Cursor: within 80 px of the cursor, sides project past corners up to 6 px; on hover they snap out to 10 px with a wet flash. On `ghost`, these four corner extensions are the entire chrome. Keyboard focus adds a crawling dashed frame 4 px outside the contour.
- Press and data: the key fills with 45° hatching at 5 px pitch left-to-right over 0.13 s while the label stays legible. On release, the hatching drains downward over 0.34 s, projection lines kick out, the pen traces the contour in both directions from the press point over 0.3 s, and a `ui` impulse of power 0.45 enters the bus.
- Birth: `button.pop(delay)` reveals the key left-to-right in 0.26 s as extended projection lines retract and the pen traces the contour once.

## Tabs

- The selection frame is a crawling dashed outline denoting a selected object.
- On selection, the leading edge jumps immediately to the new tab (`band` 700 / 50) while the trailing edge releases 90 ms later (`bandTail` 240 / 26). Mid-stretch, the top and bottom pinch inward up to 24% of height and the dashes run 5× faster.
- Once the trailing edge snaps home, the frame glows wet for 0.42 s and emits a `ui` impulse of power 0.3.
- Under Reduce Motion, the frame snaps immediately with no hatching or pen traces; color shifts and static focus dashes remain.
