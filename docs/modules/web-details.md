# Модуль web: подробности поведения

Продолжение `docs/modules/web.md` (лимит размера одного файла модуля — 8000 символов).

- Scrim без роли глотает нажатие. Scrim с ролью (Modal) глотает его же, если в точке выше него нарисован другой узел (лист Modal без роли): click на Scrim не уходит. Только Scrim: текст в кнопке по-прежнему кликает кнопку.
- `dismiss` шлётся при нажатии мимо узлов, проглоченном нажатии и по Escape (DOM-зеркало, скрытое поле); не на blur и не на клик по интерактивному узлу.
- Text (`input/text.ts`): one hidden `<input>` (`data-testid="host-text-input"`, fixed over the focused Input, `opacity: 0`, no
  pointer, 16px) binds to the Input that has Core's focus; `input` and `selectionchange` send
  `HostEvent.input` {value, caret}. While bound it owns value and caret (IME-safe): scenes that echo what it sent do
  not write it back; other text (Core's own change) does, except mid-composition. Unbound it is `hidden` (no Tab
  stop) and keeps its value. Leaving it for the page sends `blur`. Enter (no Shift, no IME) sends `submit`.
  The field is `type=text` for a password Input too: Core sends bullets, so the echo is matched by length and a typed
  password restarts from bullets on refocus. Echo matching assumes Core
  stores input as is (no trim). The sandbox's 2D renderer is draw-only (`playground.md`).
  The host sets `Input.caretX` (KIT.md): `kit.runWidth` of the text before the caret.

## Фаззер hot-swap

`tests/web/fuzz-hotswap.ts` (+ `.test.ts`): настоящие Core и хост на фейковом Rive и DOM. Прогон с сидом: стрим (чанки случайной длины; программы — реплеи `playground/streams`, `spec/gallery.oui`, `spec/t1.oui` и свой генератор форм) до случайной точки, ввод (текст не-ASCII через скрытое поле, слайдер, переключатель, вкладка, фокус), `host.setKit` + `core.setKit` (один раз, на тот же кит, A→B→A), остаток стрима. Три кита: без части свойств, без артбордов Slider/Tag/Fallback, с другими метриками. Проверяется: `state`, фокус и его `focused` в VM, значение и каретка полей, ключи и примитивы, счётчики инстансов (`created`, уничтоженные, `exiting`), props узла в VM, совпадение финала с двойником без смены кита, `destroy`. Быстрый срез в `npm test` (80 прогонов); полный — `FUZZ_N=50000 [FUZZ_SEED=1000] npx vitest run tests/web/fuzz-hotswap.test.ts`, итог дописывается в `tests/web/fuzz-hotswap-report.json`.
