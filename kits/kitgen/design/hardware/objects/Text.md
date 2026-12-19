# Text

Text in four roles (`display`, `title`, `body`, `label`) and three modes: painted panel silkscreen, a glass readout display with a block cursor for model-streamed text, and a status tag with an LED.

```js
var t = Hardware.Text(el, { style: 'body', tone: 'muted' });       // panel silkscreen
var d = Hardware.Text(p, { mode: 'display' });                      // streaming copy behind glass
d.stream('At 4.5% monthly growth, revenue reaches $82,745.');       // token by token; returns a Promise
d.set('New text');                                                  // immediate
t.reveal();                                                         // ready text powers on line by line

var tag = Hardware.Text(span, { mode: 'tag', status: 'positive' }); // label with LED
tag.set('Bus sag'); tag.setStatus('warning');
Hardware.Text(label, { style: 'label', live: true });               // Live LED ahead of label
```

Without script: a token style class (`text-display`, `text-title`, `text-body`, `text-label`) plus `.hw-text`; tone via `.hw-text--muted`; tag via `.hw-tag` containing `<i class="hw-led" data-status="positive"></i>`.

## Screen inputs

- An element with plain text and the appropriate semantic tag: `h1` for `display`, `h2` for `title`, `p` or `span` otherwise.
- Role (`style`) and tone (`tone`: `ink`, `muted`, `faint`). Write sentence case in markup; CSS transforms uppercase roles.
- For streaming: either the complete string or chunks as they arrive. Derive `rate` (tokens/s) from the actual stream; default is 15.
- For a tag: a concise status label and status token (`positive`, `warning`, `negative`, `accent`, `busy`, `off`).

## Rules

- One `display` per screen, one `title` per module.
- `label` in `ink-muted` sits above a display or control without a trailing period.
- `faint` is only for text 24 px and larger; smaller sizes lack contrast.
- Text currently written by the model belongs in `display` mode. Silkscreen is painted onto metal and never types character by character.
- Reserve vertical space ahead of time (`min-height`) for streaming text so the module never resizes mid-stream.
- Tags state the status in words. Color lives solely in the LED; tag copy is always `ink-muted`.
- Use `status: 'busy'` only while the model is actively writing. Use the Live LED only next to genuinely updating data, at most once per screen.
- Keep long panel copy around 65 characters per line, and glass display copy around 45 characters.

## Four states

| | |
| --- | --- |
| Rest | Silkscreen is static. Tag and Live LEDs breathe; `warning` pulses every 1.2 s; `negative` double-flashes every 1.4 s. |
| Cursor | Silkscreen ignores the lamp (it is matte paint). Display glass catches overhead lamp glint within 150 px. |
| Data | Each token lands in place overheated (`accent` with glow) and cools over 0.46 s. A block cursor follows the final token, blinks for 0.9 s after completion, and disappears. Every five tokens the core emits a subtle trace surge. Changing a tag's status flares the LED halo and settles over 0.56 s. |
| Birth | Ready text powers on line by line like a fluorescent backlight: flash, dip to 30%, steady glow, 70 ms stagger between lines. |

Under Reduce Motion, text appears settled immediately and LEDs burn steady.
