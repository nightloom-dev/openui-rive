# Text

Text in four roles (`display`, `title`, `body`, `label`) arriving token by token as the model writes it.

```js
var t = Atelier.Text(el, { style: 'body', tone: 'muted' });
t.stream('At 4.5% monthly growth, revenue reaches $82,745.');       // token by token; returns a Promise
t.reveal();                                                       // line-by-line reveal for ready text
t.set('New text');                                                // immediate
Atelier.Text(label, { style: 'label', live: true });              // Live badge ahead of the label
```

Without script: a token style class (`text-display`, `text-title`, `text-body`, `text-label`) plus `.at-text`; tone via `.at-text--muted`.

## Screen inputs

- An element with plain text and the appropriate semantic tag: `h1` for `display`, `h2` for `title`, `p` or `span` otherwise.
- Role (`style`) and tone (`tone`: `ink`, `muted`, `faint`).
- For streaming: either the complete string or chunks as they arrive. Derive `rate` (tokens/s) from the actual stream; default is 15.

## Rules

- One `display` per screen, one `title` per card.
- `label` in `ink-muted` sits above a number or field, sentence case, no period.
- `faint` is only for text 24 px and larger; smaller sizes lack sufficient contrast.
- Keep body copy around 65 characters per line.
- Use `stream()` for text currently being written by the model; use `reveal()` for already-complete text on screen entry. Never combine both.
- Show the Live badge only next to data that genuinely updates, and at most once per screen.
- Reserve space for streaming text ahead of time (`min-height`) so the card does not jump in height.

## Motion

Each token arrives blurred with a 5 px offset and sharpens over 380 ms. The generation core tracks the latest token and emits a gentle field impulse every five tokens. Line-by-line reveal lifts each line by 8 px over 700 ms with 70 ms stagger. The four Live bars ripple with a 1.1 s period. Under Reduce Motion, all text appears immediately.
