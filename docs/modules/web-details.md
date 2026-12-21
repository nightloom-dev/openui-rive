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
- Chart, live (`host/chart.ts`, b49.177): every 3 s a light pulse runs along each line to its last point, which answers in
  the kit's way (rings for a `hatch` kit, a flash for a `chartGlow` kit, else a beat); the pointer over the Rive canvas
  draws a visor and the value of the nearest point. The pulse has its own rAF loop, not the host's frames: `stats()` and
  the settled frame e2e waits for stay still; it stops with no line chart, in a hidden tab (step ≤ 100 ms) and on
  reducedMotion (still frame, visor).
- Slider sag (`host/sag.ts`, KIT.md `Slider.bent`): a held Slider (kit with `bent`, marks, `KitTokens.slider`) is drawn
  on the chart layer: the track bends `clamp(pointer y − track y, ±14)` px at the thumb, ticks grow near it, a bubble
  shows the value (`min`/`max`/`step` as Core rounds, else %) tilted by speed. Kit spring; on release back to 0, `bent`
  off, 0.12 s fade. Later nodes cut out as for a Chart. Not for reducedMotion, keys, no layer.

## Живой фон (b49.176)

Без `reducedMotion` слой фона перерисовывает свой цикл rAF, не `frame()`: `stats()` и успокоившийся кадр Rive его не
ждут. Курсор — `pointermove`/`pointerleave` на холсте (касание не в счёт); сила курсора `on` растёт за 0,16 с, гаснет
за 0,5 с. `grid`: линия калибровки за 9 с (вниз, потом поперёк, 30 кадров/с), перекрестие и метки `X`/`Y` на линейках в
px сцены. `dots`: точки в 150 px от курсора уходят от него до 11 px, поле дышит 0,9 px (15 кадров/с). `metal`: лампа —
пятно под курсором и блик на трассах; цикл стоит, когда лампа успокоилась. Скрытая вкладка: rAF стоит сам.

`backdropMargin` (поля листа вокруг холста, читается каждый кадр): слой больше холста на эти поля, фон и линейки `grid`
доходят до краёв листа и не заходят на сцену; сетка и числа линеек — в px сцены (0 — угол артборда), курсор на холсте
сдвигается на поля. Песочница отдаёт padding `.sheet`.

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

## Импульсы

ADR-0021 п.5, `host/pulse.ts`. Событие хоста — импульс `{ x, y, power, kind }` (сцена, px; `kind` `ui` | `data` | `stream`),
силы — как в showcase китов:

- нажатие и отпускание на узле с ролью (click): 0.45 `ui` из центра узла, `pulse` (отвечает и карточка, в которой он
  родился); `tab` — 0.3 без `pulse`. Отпускание слайдера — 0.4 `ui` у бегунка, `pulse`. Шаг слайдера — 0.14 `data`, не
  чаще раза в 140 мс. Нажатие мимо узлов — 0.3 `ui`, тихий (только фон).
- `Number`, сменивший `value`: `data`, сила `min(0.12 + 5·rel, 0.6)` (`rel` — доля изменения), `pulse` от 1 %, не чаще
  раза в 260 мс на узел. Чанк стрима: 0.2 `stream` в центре последнего вошедшего (иначе изменённого) узла, тихий, не чаще
  раза в 260 мс.
- Волна на слое фона (есть `backdropLayer`): `dots` — кольцо в поле точек (1.7 с), `grid` — фронт переобводки сетки
  (пока не дойдёт до `110 + 1000·power` px), `metal` — всплеск по трассам вокруг карточек (1.5 с). `ui` — `backdropInk`,
  `data`/`stream` — акцент (`chart[0]`: у трёх китов это accent). Пока волна жива, слой перерисовывается каждый кадр;
  после — один чистый кадр.
- `Surface` с триггером `pulse` (KIT.md) получает его, когда волна дошла: своя карточка — сразу (только `pulse`), другие —
  при силе > 0.18, через `расстояние до ближайшей точки карточки / скорость` (900 px/с у `grid`, 1100 у прочих). Тихий
  импульс карточек не трогает. `reducedMotion`: импульсов нет вовсе.
