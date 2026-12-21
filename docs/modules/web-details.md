# Модуль web: подробности поведения

Продолжение `docs/modules/web.md` (лимит размера одного файла модуля — 8000 символов).

- Scrim без роли глотает нажатие. Scrim с ролью (Modal) глотает его же, если в точке выше него нарисован другой узел (лист Modal без роли): click на Scrim не уходит. Только Scrim: текст в кнопке по-прежнему кликает кнопку.
- `dismiss` шлётся при нажатии мимо узлов, проглоченном нажатии и по Escape (DOM-зеркало, скрытое поле); не на blur и не на клик по интерактивному узлу.
- Text (`input/text.ts`): one hidden `<input>` (`data-testid="host-text-input"`, fixed over the focused Input, `opacity: 0`, no
  pointer, 16px) binds to the Input that has Core's focus; `input` and `selectionchange` send
  `HostEvent.input` {value, caret, selectionEnd} (selection kept when Core echoes it; Ctrl/Cmd+A and Shift+Arrows are the field's own; a double click on the focused Input selects the word, text taken to start at the rect's left edge). While bound it owns value and caret (IME-safe): scenes that echo what it sent do
  not write it back; other text (Core's own change) does, except mid-composition. Unbound it is `hidden` (no Tab
  stop) and keeps its value. Leaving it for the page sends `blur`. Enter (no Shift, no IME) sends `submit`.
  The field is `type=text` for a password Input too: Core sends bullets, so the echo is matched by length and a typed
  password restarts from bullets on refocus. Echo matching assumes Core
  stores input as is (no trim). The sandbox's 2D renderer is draw-only (`playground.md`).
  The host sets `Input.caretX`, `selX`, `selW` (KIT.md): `kit.runWidth` of the text before the caret / selection; with a selection `caretX` is 0.

## Живой фон (b49.176)

Без `reducedMotion` слой фона перерисовывает свой цикл rAF, не `frame()`: `stats()` и успокоившийся кадр Rive его не
ждут. Курсор — `pointermove`/`pointerleave` на холсте (касание не в счёт); сила курсора `on` растёт за 0,16 с, гаснет
за 0,5 с. `grid`: линия калибровки за 9 с (вниз, потом поперёк, 30 кадров/с), перекрестие и метки `X`/`Y` на линейках в
px сцены. `dots`: точки в 150 px от курсора уходят от него до 11 px, поле дышит 0,9 px (15 кадров/с). `metal`: лампа —
пятно под курсором и блик на трассах; цикл стоит, когда лампа успокоилась. Скрытая вкладка: rAF стоит сам.

## Фаззер hot-swap

`tests/web/fuzz-hotswap.ts` (+ `.test.ts`): настоящие Core и хост на фейковом Rive и DOM. Прогон с сидом: стрим (чанки случайной длины; программы — реплеи `playground/streams`, `spec/gallery.oui`, `spec/t1.oui` и свой генератор форм) до случайной точки, ввод (текст не-ASCII через скрытое поле, слайдер, переключатель, вкладка, фокус), `host.setKit` + `core.setKit` (один раз, на тот же кит, A→B→A), остаток стрима. Три кита: без части свойств, без артбордов Slider/Tag/Fallback, с другими метриками. Проверяется: `state`, фокус и его `focused` в VM, значение и каретка полей, ключи и примитивы, счётчики инстансов (`created`, уничтоженные, `exiting`), props узла в VM, совпадение финала с двойником без смены кита, `destroy`. Быстрый срез в `npm test` (80 прогонов); полный — `FUZZ_N=50000 [FUZZ_SEED=1000] npx vitest run tests/web/fuzz-hotswap.test.ts`, итог дописывается в `tests/web/fuzz-hotswap-report.json`.

## DOM mirror

- An invisible layer (`opacity: 0`, `pointer-events: none`, `data-testid="dom-mirror"`) inside `container`, which the
  caller positions over the canvas. One element per node with a `role`, in scene order, at the node's rect, keyed by
  `data-key`. Built on `diffScene`: kept keys keep their element (only attributes change); a key that loses its role or
  leaves the scene loses its element at once (no exit animation).
- `mirror/aria.ts` (`ariaOf`): button, tab (`aria-selected`), toggle (`checkbox`/`radio`/`switch` by `kind`,
  `aria-checked`), slider (`aria-valuenow`, 0..1), select (`combobox`), input (`<div role="textbox">`, text = value: a
  Tab stop, the host's hidden `<input>` is the one text field), `aria-disabled`.
  `aria-label` = `node.label`, else `props.label`, else `props.text`. `MenuItem` is `role: 'button'` in the scene and an
  `option` (`aria-selected`) here.
- Input: DOM focus -> `focus` (not when Core already focuses that key), blur -> `blur` (not when focus goes to another
  element with the same `data-key`), click (a `<button>`'s own Enter/Space; the option's keydown) -> `click`, arrows
  move focus (slider: `change` +-0.05, clamped to 0..1; combobox: Down/Up/Alt+Down send `click`, i.e. open the list,
  focus stays). A kept node whose `label` changed gets its attributes again (`diffScene` does not compare labels).
  `focusedKey()` moves DOM focus after every `setScene`, never away from an element outside the mirror.
- Text entry with the mirror: Tab onto an Input's element -> `focus` -> the host binds its field (which takes that
  `data-key`) and focuses it; Tab or Shift+Tab in the field focuses the mirror element of its key first, and the browser
  moves on from there. Each move is one `blur` and one `focus` (e2e AC-18).
- Modal trap (Scrim with a `role`): only nodes above it keep a Tab stop, Tab wraps. A press a Scrim swallows sends `blur`.
- Scroll: `mirror.setScroll(host.stats().scrollY)` (every frame; container clipped to the canvas): `translateY(-y)`.
- Not done: element rotation, exit animations.
