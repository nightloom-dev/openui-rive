# Text

Text in four roles (`display`, `title`, `body`, `label`) written token by token by the pen; headings carry a drafted underline.

```js
var t = Blueprint.Text(el, { style: 'body', tone: 'muted' });
t.stream('At 4.5% monthly growth, revenue reaches $82,745.');       // token by token; returns a Promise
t.reveal();                                                       // complete text revealed line by line
t.set('New text');                                                // immediate
Blueprint.Text(label, { style: 'label', live: true });            // Live indicator ahead of label
Blueprint.Text(title, { style: 'title' });                        // rule: false hides underline; guide: false hides hover guide
```

Without script: a token style class (`text-display`, `text-title`, `text-body`, `text-label`) plus `.bp-text`; tone via `.bp-text--muted`. Without script, headings underline across their full width.

## Screen inputs

- An element with plain text and the appropriate semantic tag: `h1` for `display`, `h2` for `title`, `p` or `span` otherwise.
- Role (`style`) and tone (`tone`: `ink`, `muted`, `faint`).
- For streaming: either the complete string or chunks as they arrive. Derive `rate` (tokens/s) from the actual stream; default is 15.

## Rules

- One `display` per screen, one `title` per sheet.
- `label` in `ink-muted` sits above a number or field without a trailing period. Uppercase is applied by CSS; write normal sentence case in markup.
- `faint` is only for text 24 px and larger; smaller sizes lack contrast.
- Monospace text runs wide: keep lines around 60 characters.
- Use `stream()` for text currently being written by the model; use `reveal()` for complete text on screen entry. Never combine both.
- Show the Live indicator only on data that genuinely updates, and at most once per screen.
- Reserve vertical space ahead of time (`min-height`) for streaming text so the sheet does not resize mid-stream.

## Four states

- Rest: crisp text, with headings underlined by `line-strong` spanning the last line's width.
- Cursor: beneath the hovered line, a 1 px `pencil` construction guide shoots outward from the cursor to both edges of the block, snapping line to line. `label` carries no guide.
- Data: `set()` updates text immediately and redraws the underline with wet ink. `stream()` rewrites token by token.
- Birth: each token wipes in left-to-right over 150 ms in wet ink (weight 650, color `wet`), drying over 0.76 s without changing character width. The pen tracks the latest token and emits a weak grid impulse every five tokens. A heading's underline extends along with the latest token.

Line-by-line `reveal()` wipes each line left-to-right in 420 ms with 110 ms stagger, then draws the underline. The Live indicator emits a locator ring every 2.2 s. Under Reduce Motion, text appears settled immediately.
