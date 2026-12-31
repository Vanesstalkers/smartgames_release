/**
 * Свободное перемещение карты/костяшки внутри своей руки.
 * Игрок может двигать предметы по столу, соперники видят новое положение
 * (координаты бродкастятся в player.handOffsets).
 */
(function ({ itemId, left, top }, player) {
  if (!itemId) throw new Error('Не указан предмет для перемещения');

  const deck = player
    .select('Deck')
    .find((item) => item.itemMap && Object.prototype.hasOwnProperty.call(item.itemMap, itemId));

  if (!deck) throw new Error('Предмет не найден в руке игрока');

  const clamp = (value) => {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Math.max(-2000, Math.min(4000, Math.round(num)));
  };

  const offsets = { ...(player.handOffsets || {}) };
  const next = { left: clamp(left), top: clamp(top) };

  // «Вернул на место» — предмет уезжает по нулевым координатам, храним как есть
  offsets[itemId] = next;
  player.set({ handOffsets: offsets });
});
