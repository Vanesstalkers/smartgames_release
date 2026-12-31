import * as THREE from 'three';
import diceSpriteDefault from '../../assets/dices/default-pips.png';
import diceSpriteTeam1 from '../../assets/dices/team1-pips.png';
import diceSpriteTeam2 from '../../assets/dices/team2-pips.png';
import diceSpriteTeam3 from '../../assets/dices/team3-pips.png';
import diceSpriteTeam4 from '../../assets/dices/team4-pips.png';
import { roundRectPath } from '~/lib/game/front/3d/utils/geometry.mjs';

/**
 * «Лицо» костяшки-домино: чтение значений из DOM/store и отрисовка очков
 * в CanvasTexture. Это адаптер игры «Релиз»: другое поле с другими фигурами
 * приносит свой painter.
 */

export const DICE_SPRITES = {
  default: diceSpriteDefault,
  team1: diceSpriteTeam1,
  team2: diceSpriteTeam2,
  team3: diceSpriteTeam3,
  team4: diceSpriteTeam4,
};

/** Кэш HTMLImageElement для спрайтов очков (CanvasTexture на GLB). */
export const spriteImageCache = Object.create(null);
let spriteImagesLoading = null;

export function loadDiceSpriteImages() {
  if (spriteImagesLoading) return spriteImagesLoading;
  spriteImagesLoading = Promise.all(
    Object.entries(DICE_SPRITES).map(
      ([code, url]) =>
        new Promise((resolve) => {
          if (spriteImageCache[code]?.complete) {
            resolve();
            return;
          }
          const img = new Image();
          img.onload = () => {
            spriteImageCache[code] = img;
            resolve();
          };
          img.onerror = () => resolve();
          img.src = url;
        })
    )
  );
  return spriteImagesLoading;
}

export function diceFaceEls(source) {
  if (!source) return [];
  return Array.from(source.children).filter((el) => el.classList?.contains('el'));
}

export function readDiceSideValues(store, diceId, source) {
  const attr = source?.getAttribute?.('data-face-values');
  if (attr != null && /[^,\s]/.test(attr)) {
    return attr.split(',').map((v) => {
      if (v === '') return null;
      const n = Number(v);
      return Number.isNaN(n) ? v : n;
    });
  }

  const dice = diceId ? store?.dice?.[diceId] : null;
  if (dice?.sideList?.length) {
    const values = dice.sideList.map((sid) => store.diceside?.[sid]?.value);
    if (values.length && values.every((v) => v !== undefined && v !== null)) return values;
  }

  return diceFaceEls(source)
    .map((el) => el.getAttribute('value'))
    .map((v) => (v === null || v === '' ? null : Number.isNaN(Number(v)) ? v : Number(v)));
}

/** Флаги половин, изменённых картой «Костыль» (.el.fake-value в 2D). */
export function readDiceFakeValueFlags(store, diceId, source) {
  const dice = diceId ? store?.dice?.[diceId] : null;
  if (dice?.sideList?.length) {
    return dice.sideList.map((sid) => !!(store.diceside?.[sid]?.eventData?.fakeValue));
  }
  return diceFaceEls(source).map((el) => !!el.classList?.contains('fake-value'));
}

export function readDiceTemplateCode(source) {
  const fromAttr = source?.getAttribute?.('data-face-template');
  if (fromAttr) return fromAttr;
  const el = diceFaceEls(source)[0];
  const m = el?.className?.match(/template-(\S+)/);
  return m?.[1] || 'default';
}

export function readDiceVertical(source, zone, w, h) {
  // Важно: ориентация текстуры = aspect DOM-костяшки (w/h), а не только zone.vertical.
  // data-face-vertical="0" раньше блокировал fallback h>w → горизонтальный canvas
  // на вертикальной mesh, очки «перемешивались».
  if (w >= 4 && h >= 4) return h > w;
  const fromAttr = source?.getAttribute?.('data-face-vertical');
  if (fromAttr === '1') return true;
  if (fromAttr === '0') return false;
  if (zone?.classList?.contains('vertical')) return true;
  return false;
}

/** Только очки + fake-value — locked/controls не должны пересобирать текстуру. */
export function diceFaceValuesFp(store, diceId, source, vertical) {
  const fake = readDiceFakeValueFlags(store, diceId, source)
    .map((f) => (f ? 1 : 0))
    .join('');
  return `${readDiceSideValues(store, diceId, source).join(',')}|${readDiceTemplateCode(source)}|${
    vertical ? 1 : 0
  }|f${fake}`;
}

export const FACE_CELL_PX = 70;
export const FACE_STRIDE_PX = 71;
export const FACE_RADIUS_PX = 15; // как .domino-dice > .el в 2D

export const DICE_FAKE_VALUE_FILL = 'rgba(255, 165, 0, 0.5)';

/** Рисует очки на canvas → текстура верхней грани GLB (без CSS3D-спрайтов). */
export function paintDiceFaceCanvas(meshRoot, values, templateCode, vertical, locked, fakeFlags = [], hide = false) {
  const canvas = meshRoot?.userData?.faceCanvas;
  let tex = meshRoot?.userData?.faceTex;
  const faceMat = meshRoot?.userData?.facePlane?.material;
  if (!canvas || !tex || !faceMat) return false;

  const usable = (values || []).filter((v) => v !== null && v !== undefined && v !== '');
  // Vue mid-patch: не затираем уже нарисованные очки пустыми данными
  if (!hide && !usable.length && meshRoot.userData.facePainted) return false;

  const nextW = vertical ? FACE_CELL_PX : FACE_CELL_PX * 2;
  const nextH = vertical ? FACE_CELL_PX * 2 : FACE_CELL_PX;
  const sizeChanged = canvas.width !== nextW || canvas.height !== nextH;
  canvas.width = nextW;
  canvas.height = nextH;

  const img = spriteImageCache[templateCode] || spriteImageCache.default;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let idx = 0; idx < 2; idx++) {
    const dx = vertical ? 0 : idx * FACE_CELL_PX;
    const dy = vertical ? idx * FACE_CELL_PX : 0;

    ctx.save();
    roundRectPath(ctx, dx, dy, FACE_CELL_PX, FACE_CELL_PX, FACE_RADIUS_PX);
    ctx.clip();

    if (hide) {
      ctx.fillStyle = '#111111';
      ctx.fillRect(dx, dy, FACE_CELL_PX, FACE_CELL_PX);
      ctx.restore();
      continue;
    }

    // Костыль: оранжевая подложка половины (2D inset orange)
    if (fakeFlags[idx]) {
      ctx.fillStyle = DICE_FAKE_VALUE_FILL;
      ctx.fillRect(dx, dy, FACE_CELL_PX, FACE_CELL_PX);
    }

    // Только очки (pips PNG прозрачный) — корпус даёт GLB
    const value = (values || [])[idx];
    if (img?.complete && value !== null && value !== undefined && value !== '') {
      const n = Number(value);
      if (!Number.isNaN(n) && n >= 0 && n <= 6) {
        const sx = n * FACE_STRIDE_PX;
        ctx.drawImage(img, sx, 0, FACE_CELL_PX, FACE_CELL_PX, dx, dy, FACE_CELL_PX, FACE_CELL_PX);
      }
    }
    ctx.restore();
  }

  // Разделительная полоска между половинами — как у настоящей костяшки
  if (!hide) {
    const lineThickness = Math.max(2, Math.round(FACE_CELL_PX * 0.05));
    const inset = Math.round(FACE_CELL_PX * 0.055);
    ctx.save();
    ctx.fillStyle = 'rgba(24, 18, 12, 0.9)';
    if (vertical) {
      const y = FACE_CELL_PX - lineThickness / 2;
      ctx.fillRect(inset, y, canvas.width - inset * 2, lineThickness);
    } else {
      const x = FACE_CELL_PX - lineThickness / 2;
      ctx.fillRect(x, inset, lineThickness, canvas.height - inset * 2);
    }
    ctx.restore();
  }

  // Смена 140×70 ↔ 70×140: needsUpdate недостаточно — GPU держит старый size → очки «ложатся боком».
  if (sizeChanged) {
    const newTex = new THREE.CanvasTexture(canvas);
    if ('colorSpace' in newTex) newTex.colorSpace = THREE.SRGBColorSpace;
    newTex.minFilter = THREE.LinearFilter;
    newTex.magFilter = THREE.LinearFilter;
    newTex.generateMipmaps = false;
    newTex.needsUpdate = true;
    faceMat.map = newTex;
    faceMat.needsUpdate = true;
    meshRoot.userData.faceTex = newTex;
    tex.dispose();
    tex = newTex;
  } else {
    tex.needsUpdate = true;
  }

  meshRoot.userData.facePainted = hide || usable.length > 0;
  return true;
}
