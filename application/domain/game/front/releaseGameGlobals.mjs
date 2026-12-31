function zoneAvailable(zoneId) {
  return (this.getStore().player?.[this.gameState.sessionPlayerId]?.eventData.availableZones || []).includes(zoneId);
}
function hideZonesAvailability() {
  if (this.gameState.viewerMode) return;
  if (!this.getStore().player[this.gameState.sessionPlayerId].eventData) return; // это баг, но поймать пока не получается
  this.getStore().player[this.gameState.sessionPlayerId].eventData.availableZones = [];
}

/**
 * Как Zone.checkIsAvailable → status === 'rotate':
 * нужно развернуть sideList / очки, чтобы совпасть с expectedValues соседей.
 */
export function zoneNeedsDiceRotate(store, zoneId, diceValues) {
  const zone = store?.zone?.[zoneId];
  if (!zone?.sideList?.length || !Array.isArray(diceValues) || diceValues.length < 2) return false;

  const side0 = store.zoneside?.[zone.sideList[0]];
  const side1 = store.zoneside?.[zone.sideList[1]];
  if (!side0 || !side1) return false;

  const expectedValues0 = side0.expectedValues || {};
  const expectedValues1 = side1.expectedValues || {};
  const size0 = Object.keys(expectedValues0).length;
  const size1 = Object.keys(expectedValues1).length;
  if (!size0 && !size1) return false;

  const [v0, v1] = diceValues;
  const match = (expected, size, value) => !size || (expected[value] && size === 1);

  if (match(expectedValues0, size0, v0) && match(expectedValues1, size1, v1)) return false;
  if (match(expectedValues0, size0, v1) && match(expectedValues1, size1, v0)) return true;
  return false;
}

/**
 * Сразу отражаем replaceDice в клиентском store (не ждём broadcast с сервера).
 * Возвращает undo() на случай ошибки API.
 */
function optimisticReplaceDice({ diceId, zoneId }) {
  if (!this.$set || !this.$delete) return null;

  const store = this.getStore();
  const zone = store.zone?.[zoneId];
  const dice = store.dice?.[diceId];
  const player = store.player?.[this.gameState.sessionPlayerId];
  if (!zone || !dice) return null;

  if (!zone.itemMap) this.$set(zone, 'itemMap', {});

  const undoOps = [];
  const set = (obj, key, val) => {
    const had = Object.prototype.hasOwnProperty.call(obj, key);
    const prev = obj[key];
    this.$set(obj, key, val);
    undoOps.push(() => {
      if (!had || prev === undefined) this.$delete(obj, key);
      else this.$set(obj, key, prev);
    });
  };
  const del = (obj, key) => {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) return;
    const prev = obj[key];
    this.$delete(obj, key);
    undoOps.push(() => this.$set(obj, key, prev));
  };

  // Убрать из руки / других контейнеров
  for (const deck of Object.values(store.deck || {})) {
    if (deck?.itemMap && Object.prototype.hasOwnProperty.call(deck.itemMap, diceId)) {
      del(deck.itemMap, diceId);
    }
  }
  for (const z of Object.values(store.zone || {})) {
    if (z !== zone && z?.itemMap && Object.prototype.hasOwnProperty.call(z.itemMap, diceId)) {
      del(z.itemMap, diceId);
    }
  }

  // Удаляемые костяшки в целевой зоне — убрать сразу (замена)
  for (const id of Object.keys(zone.itemMap)) {
    if (!store.dice?.[id]?.deleted) continue;
    del(zone.itemMap, id);
    set(store.dice[id], 'deleted', null);
  }

  set(zone.itemMap, diceId, {});
  const round = this.getGame?.(this.game?._id)?.round ?? this.currentRound?.();
  if (round != null) set(dice, 'placedAtRound', round);
  if (dice.deleted) set(dice, 'deleted', null);

  // Автоповорот как на сервере (addItem status === 'rotate')
  const values = (dice.sideList || []).map((sid) => store.diceside?.[sid]?.value);
  if (zoneNeedsDiceRotate(store, zoneId, values) && Array.isArray(dice.sideList) && dice.sideList.length >= 2) {
    set(dice, 'sideList', [...dice.sideList].reverse());
  }

  const prevZones = [...(player?.eventData?.availableZones || [])];
  const prevPicked = this.gameCustom.pickedDiceId;
  this.hideZonesAvailability();
  this.gameCustom.pickedDiceId = '';
  undoOps.push(() => {
    if (player?.eventData) player.eventData.availableZones = prevZones;
    this.gameCustom.pickedDiceId = prevPicked;
  });

  return () => {
    for (let i = undoOps.length - 1; i >= 0; i--) undoOps[i]();
  };
}

function calcGamePlaneCustomStyleData({ gamePlaneScale, isMobile }) {
  const p = {};
  const gamePlane = document.getElementById('gamePlane');
  if (gamePlane instanceof HTMLElement) {
    const gamePlaneRect = gamePlane.getBoundingClientRect();
    const planes = gamePlane.querySelectorAll('.plane, .fake-plane');
    planes.forEach((plane) => {
      const rect = plane.getBoundingClientRect();
      const offsetTop = rect.top - gamePlaneRect.top;
      const offsetLeft = rect.left - gamePlaneRect.left;

      if (p.t == undefined || rect.top < p.t) p.t = rect.top;
      if (p.b == undefined || rect.bottom > p.b) p.b = rect.bottom;
      if (p.l == undefined || rect.left < p.l) p.l = rect.left;
      if (p.r == undefined || rect.right > p.r) p.r = rect.right;

      if (p.ot == undefined || offsetTop < p.ot) p.ot = offsetTop;
      if (p.ol == undefined || offsetLeft < p.ol) p.ol = offsetLeft;
    });
    // вычисляем центр для определения корректного transform-origin (нужен для вращения gp-content)
    this.gameCustom.gamePlaneTransformOrigin = {
      [this.gameState.gameId]: {
        x: (p.r - p.l) / (gamePlaneScale * 2) + p.ol / gamePlaneScale,
        y: (p.b - p.t) / (gamePlaneScale * 2) + p.ot / gamePlaneScale,
      },
    };

    const onePlaneMultiplier = planes.length === 1 ? 2 : 1;

    return {
      height: (onePlaneMultiplier * (p.b - p.t)) / gamePlaneScale + 'px',
      width: (onePlaneMultiplier * (p.r - p.l)) / gamePlaneScale + 'px',
      top: `calc(50% - ${(p.b - p.t) / 2 + p.ot * 1}px)`,
      left: `calc(50% - ${(p.r - p.l) / 2 + p.ol * 1}px)`,
    };
  }
}
function hidePreviewPlanes() {
  this.gameCustom.selectedFakePlanes = {};
}

/** Стиль preview-плоскости с учётом rotation (как в previewPlaneOnField). */
function buildFakePlanePreviewStyle(previewStyle) {
  const style = { ...previewStyle };
  switch (Number(style.rotation) || 0) {
    case 1:
      style.left = parseInt(style.left, 10) + parseInt(style.width, 10);
      break;
    case 2:
      style.left = parseInt(style.left, 10) + parseInt(style.width, 10);
      style.top = parseInt(style.top, 10) + parseInt(style.height, 10);
      break;
    case 3:
      style.top = parseInt(style.top, 10) + parseInt(style.height, 10);
      break;
    default:
      break;
  }
  delete style.width;
  delete style.height;
  return style;
}

/** Hover: показать preview блока без кнопки подтверждения. */
function showFakePlaneHoverPreview({ joinPlaneId, style: previewStyle }) {
  if (!joinPlaneId || !previewStyle) return;
  if (this.gameState?.cardWorkerAction?.show) return; // после клика не перебиваем выбор
  const style = buildFakePlanePreviewStyle(previewStyle);
  this.hidePreviewPlanes();
  if (this.$set) this.$set(this.gameCustom.selectedFakePlanes, joinPlaneId, style);
  else this.gameCustom.selectedFakePlanes = { [joinPlaneId]: style };
}

function clearFakePlaneHoverPreview() {
  if (this.gameState?.cardWorkerAction?.show) return;
  this.hidePreviewPlanes();
}

export default {
  zoneAvailable,
  hideZonesAvailability,
  optimisticReplaceDice,
  calcGamePlaneCustomStyleData,
  hidePreviewPlanes,
  buildFakePlanePreviewStyle,
  showFakePlaneHoverPreview,
  clearFakePlaneHoverPreview,
};

export const gameCustomArgs = {
  pickedDiceId: '',
  selectedDiceSideId: '',
  selectedCard: '',
  selectedPlane: '',
  selectedFakePlanes: {},
  gamePlaneTranslateX: 0,
  gamePlaneTranslateY: 0,
  gamePlaneRotation: 0,
  gamePlaneTransformOrigin: {},
  viewerState: { showCards: {} },
};
