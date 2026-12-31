(class Player extends lib.game._objects.Player {
  constructor(data, { parent }) {
    super(data, { parent });
    this.set({
      eventData: {
        availableZones: [], // без предустановленного значения не будет работать реактивность на фронте (сразу после запуска игры)
        availablePorts: [], // чтобы избавиться от лишних проверок в коде
      },
      // Свободное расположение карт/костяшек в руке: { [itemId]: { left, top } }
      handOffsets: {},
    });
    this.broadcastableFields(['handOffsets']);
  }
  checkHandDiceLimit() {
    const game = this.game();
    const hand = this.find('Deck[domino]');

    if (hand.itemsCount() > game.settings.playerHandLimit) {
      // слишком много доминошек в руке

      const disablePlayerHandLimit = this.eventData.disablePlayerHandLimitAtRound == game.round;
      this.set({ eventData: { disablePlayerHandLimitAtRound: null } });

      if (disablePlayerHandLimit) return;

      hand.moveAllItems({
        target: game.find('Deck[domino]'),
        markDelete: true, // сбрасываем флаги удаления и т.п.
      });

      game.logs({
        msg: `У игрока {{player}} превышено максимальное количество костяшек в руке на конец хода. Все его костяшки сброшены в колоду.`,
        userId: this.userId,
      });
    }
  }
});
