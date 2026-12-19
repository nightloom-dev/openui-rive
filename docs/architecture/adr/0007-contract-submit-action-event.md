# ADR-0007: Контракт v0+ — событие `submit` и исходное событие действия

- Статус: accepted (форма `submit` согласована лидом unwinned в треде openui_rive-wisp-hf4; правка контракта целиком
  одобрена им на коммите bba51b6 в треде openui_rive-wisp-3y7, 2026-12-18)
- Дата: 2026-12-18
- Машина/автор: naezo
- Задача: openui_rive-egl.28

## Контекст

1. AC-17 требует, чтобы Enter в поле формы отправлял форму. В `HostEvent` нет такого события, а в плоской сцене нет
   принадлежности узла к форме: хост не может сам найти кнопку отправки (decision openui_rive-771).
2. Conformance L2 (`interactions.json` фикстур) сверяет события действий целиком: `type`, `params`,
   `humanFriendlyMessage`, `formName`, `formState`. `Core.onHostAction` отдаёт только `{action, args}` — форму,
   удобную хосту; `formName`, `formState` и `humanFriendlyMessage` кастомных действий из неё не восстановить.

## Варианты

1. Хост ищет кнопку формы по сцене — в сцене нет дерева; пришлось бы добавить `SceneNode.form` и правило выбора
   кнопки в двух местах (хост и DOM-зеркало).
2. `HostEvent {type: 'submit', key}`; форму и её действие находит Core по своему дереву.
3. Для L2: раннер берёт события из внутренностей Core (`runtime`) — мимо настоящего пути `dispatch` → `onHostAction`,
   нарушает смысл L2.
4. Для L2: `onHostAction` дополнительно отдаёт исходное событие рантайма языка в необязательном поле `event`.

## Решение

Варианты 2 и 4, оба аддитивные (в коде помечены «v0+ (ADR-0007)»):

- `HostEvent` получает вариант `{ type: 'submit'; key: string }`. `key` — узел поля, где нажат Enter. Хост шлёт его
  по Enter без Shift и вне IME-композиции. Core выполняет действие формы-предка так же, как клик по её кнопке
  отправки (первая кнопка с действием в `buttons` формы; у библиотеки фикстур — первая кнопка формы). Поле вне
  формы или форма без кнопки с действием — событие игнорируется. Многострочное поле `submit` не обрабатывает.
- `ActionEvent { type, params, humanFriendlyMessage, formState?, formName? }` — структурная копия события рантайма
  языка, без импорта `@openuidev/lang-core` в контракт.
- `Core.onHostAction(cb)`: аргумент `{ action, args, event? }`. `action` и `args` не меняются; `event` — исходное
  событие. Хост и песочница поле не читают.

## Последствия

- Хост: одна строка отправки `submit`; тест Enter в AC-17 перестаёт быть fixme после задачи openui_rive-egl.26.
- Core: обработчик `submit` у полей ввода (egl.26); `event` в `onHostAction` и `componentType: "input"` в полях
  формы (openui_rive-0et.4).
- Правило выбора кнопки отправки живёт в одном месте — в компоненте `Form`.
- Долг: `CoreOptions.library: unknown` остаётся (openui_rive-vio) — закрыт: `LibrarySpec` в src/contracts (openui_rive-vio).
