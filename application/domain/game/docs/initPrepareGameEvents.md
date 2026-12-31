# Событие `initPrepareGameEvents`

Файл: `actions/initPrepareGameEvents.js`.

## Назначение

Фаза **подготовки к игре** (`status: 'PREPARE_START'`, подпись «Подготовка к игре»): игроки по очереди выкладывают на стол стартовые игровые блоки («самолёты» / `plane`), пока на поле не окажется не меньше `game.settings.planesNeedToStart` штук. После этого событие сбрасывается и запускается обычный игровой процесс (`startGame`).

## Связь с общим событием

Через `domain.game.events.common.putPlaneFromHand()` подтягиваются:

- объект `data` (в т.ч. `extraPlanes`);
- обработчики `NO_AVAILABLE_PORTS`, `TRIGGER`, `TRIGGER_EXTRA_PLANE`, `CHECK_PLANES_IN_HANDS`.

Логика размещения из руки, конфликтов портов и подсветки портов при этом опирается на общий модуль `putPlaneFromHand`; в `initPrepareGameEvents` переопредён свой обработчик **`ADD_PLANE`**, адаптированный под сценарий «один из нескольких вариантов в руке» и стартовую подготовку поля.

## Инициализация (`init`)

1. Выполняется `game.run('putStartPlanes')`.
2. Если на столе (`game.decks.table`) уже достаточно блоков (`>= planesNeedToStart`), эмитится `RESET`, вызывается `game.run('startGame')`, выход — фаза подготовки не нужна.
3. Иначе выставляются статус и подпись подготовки, вызывается `initPrepareStartFieldStep`.
4. Каждому игроку вешается слушатель `setEventWithTriggerListener(this)` для работы триггеров/размещения в этой фазе.

Явный `RESET` + `startGame` сделан без `{ resetEvent: true }`, чтобы корректно сбрасывалось событие `player.#eventWithTriggerListener` (см. комментарий в коде).

## Шаг «нарисовать руку активному игроку» (`initPrepareStartFieldStep`)

1. Активируется следующий игрок (`game.selectNextActivePlayer()`).
2. В `eventData` задаются UI-поля: сброс флагов кнопок, для `roundBtn` подпись «Помочь выложить».
3. Из колоды в руку (`Deck[plane]`) переносится до `game.settings.planesToChoose` случайных блоков через `game.getSmartRandomPlaneFromDeck({ sort: false })`; в `eventData.plane[id]` помечается `oneOfMany: true` — игрок выбирает **один** вариант, остальные после выбора убираются.
4. Игрок активируется, перезапускается таймер `lib.timers.timerRestart` с `game.settings.timeToPlaceStartPlane`.

## Обработчик `ADD_PLANE`

При успешном размещении блока с руки на поле:

- если блок был из группы «один из многих» или «дополнительный» (`extraPlane`) — остальные кандидаты из той же группы возвращаются в общую колоду `Deck[plane]`, флаги в `eventData.plane` очищаются;
- если в руке остались блоки, которые всё ещё нужно разместить (не `extraPlane` / не `oneOfMany` в смысле оставшейся обязанности) — эмитится `NO_AVAILABLE_PORTS` (режим подсказки/исправления поля);
- иначе игрок деактивируется, очищается часть `eventData`, всё содержимое руки уходит в колоду;
- если на столе всё ещё меньше `planesNeedToStart` — снова вызывается `initPrepareStartFieldStep` (следующий круг подготовки);
- если не включён рекурсивный режим размещения (`addPlaneRecursiveMode`) — `RESET` и `startGame`;
- в рекурсивном режиме слушатель не снимается (`preventListenerRemove`), пока не завершится цепочка размещений.

## Рекурсивное размещение

- **`ADD_PLANE_RECURSIVE_STARTED`** — выставляет `addPlaneRecursiveMode = true`, чтобы цепочка `ADD_PLANE` (например, после карт в `playRoundStartCards`) не обрывалась преждевременным переходом в `startGame`.
- **`ADD_PLANE_RECURSIVE_ENDED`** — снимает флаг; если блоков на столе всё ещё мало — остаёмся в событии; иначе `RESET` и `startGame`.

## Таймер

- **`PLAYER_TIMER_END`** — эмитит `END_ROUND` (глобальный `PLAYER_TIMER_END` для основного процесса появляется позже, в `initGameProcessEvents`).
- **`END_ROUND`** — пишет в лог автоматическое размещение блока, эмитит `CHECK_PLANES_IN_HANDS`; если игра уже `FINISHED`, выход без повторной обработки, чтобы не зациклиться при ошибках стартовой раскладки.

## Сброс (`RESET`)

По всем игрокам:

- сбрасываются `eventData` (кнопки раунда, порты);
- снимается `removeEventWithTriggerListener`;
- блоки из `eventData.plane`, помеченные `initPlane`, возвращаются в колоду;
- очищается `eventData.plane`.

Затем вызывается `this.destroy()` у события.

## Контекст вызова

Событие создаётся с `{ allowedPlayers: this.players() }` — участвуют все игроки партии.
