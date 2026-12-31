/**
 * GLB-карты в руке (по аналогии с dice): настоящая модель card.glb + CanvasTexture
 * с лицом карты, raycast-наведение/клик/перетаскивание. DOM-карта в 3D-режиме
 * остаётся источником данных и позиции (скрыта, opacity 0), а рисуется модель.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import cardGlbUrl from '../../assets/models/card.glb';
import { CARD_THICKNESS_PX, CARD_LIFT_PX } from '~/lib/game/front/3d/constants.mjs';
import { offsetInAncestor, readNodeTranslate } from '~/lib/game/front/3d/utils/dom.mjs';
import { disposeCardMesh } from '../card-model.mjs';
import { loadCardImage, paintCardFaceCanvas, CARD_INFO_BTN, CARD_PLAY_BTN } from '../card-face.mjs';

/** Прямоугольники интерактивных зон карты в её координатах (CSS-px) */
function cardZones(w, h) {
  const info = {
    x: w - CARD_INFO_BTN.right - CARD_INFO_BTN.size,
    y: CARD_INFO_BTN.top,
    w: CARD_INFO_BTN.size,
    h: CARD_INFO_BTN.size,
  };
  const play = { x: 0, y: h - CARD_PLAY_BTN.height, w, h: CARD_PLAY_BTN.height };
  return { info, play };
}

function inRect(r, x, y) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export default {
  data() {
    return {
      cardItems: new Map(),
      cardTemplate: null,
      cardBodyMat: null,
    };
  },
  mounted() {
    this._hoveredCardId = null;
  },
  methods: {
    async loadCardModel() {
      try {
        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync(cardGlbUrl);
        const root = gltf.scene || gltf.scenes?.[0];
        if (!root) return;
        const bodyMat = new THREE.MeshStandardMaterial({
          color: 0x2a2d38,
          roughness: 1,
          metalness: 0,
        });
        bodyMat.userData.ownsMaterial = true;
        root.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = false;
          o.receiveShadow = false;
          if (Array.isArray(o.material)) {
            o.material.forEach((m) => m?.dispose?.());
          } else {
            o.material?.dispose?.();
          }
          o.material = bodyMat;
        });
        this.cardBodyMat = bodyMat;
        this.cardTemplate = root;
        if (this.active) this.syncCardMeshes();
      } catch (err) {
        console.warn('[Game3D] failed to load card.glb', err);
      }
    },

    createCardMesh() {
      if (!this.cardTemplate) return null;
      const root = new THREE.Group();
      const model = this.cardTemplate.clone(true);
      const mat =
        this.cardBodyMat?.clone() ||
        new THREE.MeshStandardMaterial({ color: 0x2a2d38, roughness: 1, metalness: 0 });
      mat.userData = { ...(mat.userData || {}), ownsMaterial: true };
      model.traverse((o) => {
        if (!o.isMesh) return;
        o.material = mat;
      });
      root.add(model);
      root.userData.model = model;
      root.userData.bodyMat = mat;

      // Лицо карты — CanvasTexture на плашке над коробкой (как очки у костяшки)
      const faceCanvas = document.createElement('canvas');
      faceCanvas.width = 360;
      faceCanvas.height = 540;
      const faceTex = new THREE.CanvasTexture(faceCanvas);
      if ('colorSpace' in faceTex) faceTex.colorSpace = THREE.SRGBColorSpace;
      faceTex.minFilter = THREE.LinearFilter;
      faceTex.magFilter = THREE.LinearFilter;
      faceTex.generateMipmaps = false;
      faceTex.needsUpdate = true;
      const faceMat = new THREE.MeshBasicMaterial({
        map: faceTex,
        transparent: true,
        depthWrite: false,
        alphaTest: 0.1,
        side: THREE.DoubleSide,
      });
      faceMat.userData = { ownsMaterial: true };
      const faceGeom = new THREE.PlaneGeometry(1, 1);
      const facePlane = new THREE.Mesh(faceGeom, faceMat);
      facePlane.userData = { ownsGeometry: true };
      // Как у костяшки: чуть выше верхней грани коробки (0.5 в unit-модели)
      facePlane.position.set(0, 0, 0.5 + 0.03);
      root.add(facePlane);
      root.userData.faceCanvas = faceCanvas;
      root.userData.faceTex = faceTex;
      root.userData.facePlane = facePlane;
      root.userData.facePainted = false;
      return root;
    },

    /**
     * Синхронизация GLB-карт с DOM-картами руки: позиция, размер, лицо, скрытие DOM.
     * Вызывается из периодического sync (и из layoutBoard).
     */
    syncCardMeshes() {
      const inner = this.$refs.handsInner;
      const outer = this.$refs.boardSource;
      const group = this.diceBoardGroup;
      if (!inner || !outer || !group || !this.cardItems) return;
      if (!this.cardTemplate) return;

      const ow = outer.offsetWidth || 1;
      const oh = outer.offsetHeight || 1;
      const innerLeft = parseFloat(inner.style.left) || 0;
      const innerTop = parseFloat(inner.style.top) || 0;
      const th = CARD_THICKNESS_PX;
      const used = new Set();

      inner.querySelectorAll('.game-3d-hand-tray .card-event[data-card-id]').forEach((node) => {
        if (node.closest('.preview')) return;
        const id = node.getAttribute('data-card-id');
        if (!id) return;
        if (window.getComputedStyle(node).display === 'none') return;
        const w = node.offsetWidth;
        const h = node.offsetHeight;
        if (w < 4 || h < 4) return;

        const host = node.closest('.game-3d-hand-tray');
        if (!host) return;
        const offset = offsetInAncestor(node, host);
        if (!offset) return;

        // Смещение карты в руке (drag) — CSS-свойство translate
        const shift = readNodeTranslate(node);
        offset.x += shift.x;
        offset.y += shift.y;
        // Выделение карты: .selected { transform: translateY(-24px) } — читаем ty
        const tr = window.getComputedStyle(node).transform;
        if (tr && tr !== 'none') {
          try {
            const m = new DOMMatrix(tr);
            offset.x += m.e || 0;
            offset.y += m.f || 0;
          } catch (e) {
            /* ignore */
          }
        }

        const hostLeft = parseFloat(host.style.left) || 0;
        const hostTop = parseFloat(host.style.top) || 0;
        const rotMatch = (host.style.transform || '').match(/rotate\((-?\d+(?:\.\d+)?)deg\)/);
        const rotDeg = rotMatch ? Number(rotMatch[1]) : 0;
        const rad = (rotDeg * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const hostW = host.offsetWidth || 1;
        const hostH = host.offsetHeight || 1;
        const localCX = offset.x + w / 2;
        const localCY = offset.y + h / 2;
        const dx = localCX - hostW / 2;
        const dy = localCY - hostH / 2;
        const cssX = innerLeft + hostLeft + hostW / 2 + dx * cos - dy * sin - ow / 2;
        const cssY = innerTop + hostTop + hostH / 2 + dx * sin + dy * cos - oh / 2;

        let item = this.cardItems.get(id);
        if (!item || !item.mesh) {
          const mesh = this.createCardMesh();
          if (!mesh) return;
          group.add(mesh);
          item = { mesh, sourceNode: node, faceKey: '', image: null, w, h };
          this.cardItems.set(id, item);
        }
        item.sourceNode = node;
        item.w = w;
        item.h = h;

        item.mesh.position.set(cssX, -cssY, CARD_LIFT_PX + th / 2);
        item.mesh.rotation.set(0, 0, -rad);
        item.mesh.scale.set(w, h, th);
        item.mesh.visible = true;

        // DOM-карта — только источник данных: прячем её и её кнопки
        node.classList.add('card-3d-src-hidden');

        // Лицо карты
        const bg = window.getComputedStyle(node).backgroundImage || '';
        const m = bg.match(/url\(["']?([^"')]+)["']?\)/);
        const url = m ? m[1] : '';
        if (url && (!item.image || item.imageUrl !== url)) {
          item.imageUrl = url;
          item.image = null;
          item.faceKey = '';
          loadCardImage(url).then((img) => {
            if (this.cardItems.get(id) !== item) return;
            item.image = img;
            if (img) item.faceKey = '';
          });
        }

        const playBtn = node.querySelector('.play-btn');
        const playLabel = playBtn ? (playBtn.textContent || '').trim() : '';
        const hovered = this._hoveredCardId === id;
        const played = node.classList.contains('played');
        const selectable = node.classList.contains('selectable');
        const key = `${url}|${hovered ? 1 : 0}|${playLabel}|${played ? 1 : 0}|${selectable ? 1 : 0}`;
        if (key !== item.faceKey) {
          paintCardFaceCanvas(item.mesh.userData.faceCanvas, {
            image: item.image,
            width: w,
            height: h,
            playLabel,
            hovered,
            played,
            selectable,
          });
          item.mesh.userData.faceTex.needsUpdate = true;
          item.faceKey = key;
        }
        used.add(id);
      });

      // Убрать исчезнувшие карты
      for (const [id, item] of this.cardItems) {
        if (used.has(id)) continue;
        group.remove(item.mesh);
        disposeCardMesh(item.mesh);
        this.cardItems.delete(id);
        if (this._hoveredCardId === id) this._hoveredCardId = null;
      }
    },

    /** Raycast по GLB-картам: DOM-источник + точка попадания */
    pickCardHitAt(clientX, clientY) {
      const host = this.$refs.host;
      if (!host || !this.camera || !this.cardItems?.size || !this._raycaster) return null;
      if (!this.setHoverNdc(clientX, clientY)) return null;
      this.diceBoardGroup?.updateMatrixWorld(true);
      this._raycaster.setFromCamera(this._hoverNdc, this.camera);
      const roots = [];
      for (const [id, item] of this.cardItems) {
        if (!item.mesh?.visible) continue;
        item.mesh.userData.cardItemId = id;
        roots.push(item.mesh);
      }
      if (!roots.length) return null;
      const hit = this._raycaster.intersectObjects(roots, true)[0];
      if (!hit) return null;
      let obj = hit.object;
      while (obj && obj.userData?.cardItemId == null) obj = obj.parent;
      const id = obj?.userData?.cardItemId;
      const item = id ? this.cardItems.get(id) : null;
      return {
        id,
        item,
        source: item?.sourceNode || null,
        object: obj,
        point: hit.point || null,
        distance: hit.distance || 0,
      };
    },

    /**
     * Клик по 3D-карте: определяем, куда попали — «Разыграть», «i» или сама карта,
     * и диспатчим click в соответствующий DOM-элемент (он скрыт, но обработчики живы).
     */
    dispatchCardClick(hit, clientX, clientY) {
      const { item, source } = hit;
      let target = source;
      if (item?.mesh && hit.point) {
        const local = item.mesh.worldToLocal(hit.point.clone());
        const px = (local.x + 0.5) * item.w;
        const py = (0.5 - local.y) * item.h;
        const zones = cardZones(item.w, item.h);
        const infoBtn = source.querySelector('.card-info-btn');
        const playBtn = source.querySelector('.play-btn');
        if (infoBtn && inRect(zones.info, px, py)) target = infoBtn;
        else if (playBtn && inRect(zones.play, px, py)) target = playBtn;
      }
      target.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX, clientY })
      );
    },

    /** Hover по GLB-картам: подсветка (кнопки на лице) + курсор */
    updateCardHover(clientX, clientY) {
      if (!this.active) return;
      const hit = this.pickCardHitAt(clientX, clientY);
      const id = hit?.id || null;
      if (id !== (this._hoveredCardId || null)) {
        this._hoveredCardId = id;
      }
      const host = this.$refs.host;
      if (!host) return;
      if (id && hit?.source) {
        const clickable =
          !hit.source.classList.contains('locked') && !hit.source.classList.contains('played');
        if (clickable) host.style.cursor = 'pointer';
      } else if (!this._hoveredDiceId && !this._fakePlaneHoverId && !this._ghostZoneId) {
        host.style.cursor = '';
      }
    },

    clearCardHover() {
      this._hoveredCardId = null;
    },

    clearCardItems() {
      const group = this.diceBoardGroup;
      if (this.cardItems) {
        for (const [, item] of this.cardItems) {
          group?.remove(item.mesh);
          disposeCardMesh(item.mesh);
        }
        this.cardItems.clear();
      }
      this.cardTemplate = null;
      this.cardBodyMat?.dispose?.();
      this.cardBodyMat = null;
    },

    /**
     * В 3D карта теперь GLB-модель (cardItems), поэтому плоская коробка из
     * boxes.mjs не нужна — метод-заглушка перекрывает корневой syncCardBoxes.
     */
    syncCardBoxes() {
      this.syncCardMeshes();
    },
  },
};
