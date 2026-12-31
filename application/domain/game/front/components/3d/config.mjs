/**
 * Конфигурация 3D-слоя для игры «Релиз».
 *
 * Ядро (lib/game/front/3d) не знает ни про блоки, ни про костяшки: всё, что
 * зависит от конкретной игры, описано здесь и передаётся в миксины через `this.g3d`.
 * Другая игра (billion, auto, bank…) создаёт такой же объект со своими
 * селекторами и своим адаптером фигур — код ядра при этом не меняется.
 *
 * Сейчас ядро читает `sel` (селекторы элементов). Остальные ключи — задел
 * на следующем шаге: `hitTargets` (порядок целей клика) и `seats` (места рук)
 * пока зашиты дефолтами в ядре.
 */

/** Селекторы игрового дерева «Релиза». */
export const SELECTORS = {
  planes: '.plane',
  bridges: '.bridge',
  slots: '.fake-plane',
  pieces: '.domino-dice',
  zones: '.zone',
  availableZones: '.zone.available',
  cardEvent: '.card-event',
  playBtn: '.play-btn',
  cardInfoBtn: '.card-info-btn',
  selectablePlane: '.plane.selectable',
  handTray: '.game-3d-hand-tray',
  handEmpty: '.player.hand-empty',
  hud: '.game-3d__dice-controls-hud',
};

/** Места для рук: своя — снизу, соперники — по сторонам. */
export const SEATS = ['bottom', 'top', 'left', 'right'];

/**
 * @returns {object} конфиг, который получают миксины через `this.g3d`
 */
export function createRelease3dConfig() {
  return {
    sel: SELECTORS,
    seats: SEATS,
  };
}

export default createRelease3dConfig;
