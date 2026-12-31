import * as THREE from 'three';
import { DICE_GHOST_OPACITY } from '~/lib/game/front/3d/constants.mjs';

/**
 * Внешний вид костяшки в 3D: подсветки (выбор, hover, удаление, ghost),
 * прозрачность, состояние половин. Завязано на структуру GLB-модели костяшки.
 */

/** Подсветка Рефакторинг — цвет корпуса GLB */
export const DICE_BODY_COLOR = 0xffffff;
export const DICE_SELECT_COLOR = 0xf4e205;
export const DICE_BODY_EMISSIVE = 0xffffff;
export const DICE_SELECT_EMISSIVE = 0xf4e205;
/** Выбранная костяшка в руке — как inset lightgreen в 2D */
export const DICE_HAND_PICK_COLOR = 0x90ee90;
/** Подсветка половины после карты «Костыль» — как .el.fake-value (orange) в 2D */

export function resetDiceFaceTint(meshRoot) {
  const faceMat = meshRoot?.userData?.facePlane?.material;
  if (faceMat?.color) faceMat.color.setHex(0xffffff);
}

/** Подсветка selectable / руки: корпус + лёгкий tint очков. */
export function applyDiceBodyHighlight(meshRoot, selectable, hovered = false, extra = {}) {
  const mat = meshRoot?.userData?.bodyMat;
  if (!mat) return;
  const faceMat = meshRoot?.userData?.facePlane?.material;
  const { picked = false, inHand = false, hide = false } = extra;

  if (hide) {
    mat.color.setHex(0x1a1a1a);
    mat.emissive?.setHex?.(0x111111);
    if (mat.emissiveIntensity != null) mat.emissiveIntensity = hovered ? 0.04 : 0.08;
    if (faceMat?.color) faceMat.color.setHex(0xffffff);
    return;
  }

  if (inHand && picked) {
    const c = new THREE.Color(DICE_HAND_PICK_COLOR);
    if (hovered) c.multiplyScalar(0.75);
    mat.color.copy(c);
    mat.emissive?.copy?.(c);
    if (mat.emissiveIntensity != null) mat.emissiveIntensity = hovered ? 0.2 : 0.42;
    if (faceMat?.color) faceMat.color.copy(c);
    return;
  }

  if (inHand && hovered) {
    mat.color.setHex(DICE_BODY_COLOR).multiplyScalar(0.62);
    mat.emissive?.setHex?.(DICE_BODY_EMISSIVE);
    if (mat.emissiveIntensity != null) mat.emissiveIntensity = 0.08;
    if (faceMat?.color) faceMat.color.setRGB(0.62, 0.62, 0.62);
    return;
  }

  resetDiceFaceTint(meshRoot);

  if (selectable) {
    const c = new THREE.Color(DICE_SELECT_COLOR);
    if (hovered) c.multiplyScalar(0.7);
    mat.color.copy(c);
    mat.emissive?.copy?.(c);
    if (mat.emissiveIntensity != null) mat.emissiveIntensity = hovered ? 0.18 : 0.35;
  } else {
    mat.color.setHex(DICE_BODY_COLOR);
    mat.emissive?.setHex?.(DICE_BODY_EMISSIVE);
    if (mat.emissiveIntensity != null) mat.emissiveIntensity = 0.22;
  }
}

/** Удалённая костяшка в 3D — полупрозрачный корпус GLB (очки остаются чёткими). */
export function applyDiceDeletedOpacity(meshRoot, deleted, locked) {
  const opacity = deleted ? 0.35 : locked ? 0.5 : 1;
  const applyMat = (mat) => {
    if (!mat) return;
    mat.transparent = true;
    mat.opacity = opacity;
    mat.depthWrite = opacity >= 0.99;
    // Иначе emissive «забивает» прозрачность — корпус выглядит непрозрачным
    if (mat.emissiveIntensity != null) {
      if (deleted) mat.emissiveIntensity = 0.04;
      else if (locked) mat.emissiveIntensity = Math.min(mat.emissiveIntensity, 0.12);
    }
    mat.needsUpdate = true;
  };

  applyMat(meshRoot?.userData?.bodyMat);
  meshRoot?.userData?.model?.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach(applyMat);
  });

  const faceMat = meshRoot?.userData?.facePlane?.material;
  if (faceMat) {
    faceMat.opacity = locked && !deleted ? 0.5 : 1;
  }
}

/** Ghost-превью размещения — полупрозрачные корпус и очки. */
export function applyDiceGhostOpacity(meshRoot) {
  const opacity = DICE_GHOST_OPACITY;
  const applyMat = (mat) => {
    if (!mat) return;
    mat.transparent = true;
    mat.opacity = opacity;
    mat.depthWrite = false;
    if (mat.emissiveIntensity != null) mat.emissiveIntensity = 0.06;
    mat.needsUpdate = true;
  };

  applyMat(meshRoot?.userData?.bodyMat);
  meshRoot?.userData?.model?.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach(applyMat);
  });

  const faceMat = meshRoot?.userData?.facePlane?.material;
  if (faceMat) {
    faceMat.transparent = true;
    faceMat.opacity = opacity;
    faceMat.depthWrite = false;
    faceMat.alphaTest = 0.02;
    faceMat.needsUpdate = true;
  }
}

export function syncDiceFaceStateClasses(faceEl, source, vertical) {
  faceEl.classList.toggle('selectable', !!source?.classList?.contains('selectable'));
  faceEl.classList.toggle('locked', !!source?.classList?.contains('locked'));
  faceEl.classList.toggle('deleted', !!source?.classList?.contains('deleted'));
  faceEl.classList.toggle('vertical', !!vertical);
}

export function syncDiceFaceControls(faceEl, source) {
  const srcControls = source?.querySelector?.(':scope > .controls');
  let faceControls = faceEl.querySelector(':scope > .controls');

  if (!srcControls) {
    faceControls?.remove();
    return;
  }

  if (!faceControls) {
    faceControls = srcControls.cloneNode(true);
    faceEl.appendChild(faceControls);
  } else {
    const srcBtns = Array.from(srcControls.querySelectorAll(':scope > .control'));
    const faceBtns = Array.from(faceControls.querySelectorAll(':scope > .control'));
    if (srcBtns.length !== faceBtns.length) {
      const next = srcControls.cloneNode(true);
      faceControls.replaceWith(next);
      faceControls = next;
    } else {
      srcBtns.forEach((srcBtn, idx) => {
        faceBtns[idx].className = srcBtn.className;
      });
    }
  }

  faceControls.style.pointerEvents = 'auto';
}
