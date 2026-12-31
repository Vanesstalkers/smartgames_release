import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import dominoGlbUrl from '../../assets/models/domino.glb';
import { zoneNeedsDiceRotate } from '../../../releaseGameGlobals.mjs';

/**
 * Игровой адаптер фигур: костяшки-домино.
 * Тут всё, что специфично для «Релиза»: GLB-модель домино, очки на грани,
 * подсветки, ghost-превью в зону, HUD повернуть/удалить, чтение значений из DOM.
 *
 * Для другой игры этот файл заменяется своим адаптером (свой меш, свой painter),
 * ядро lib/game/front/3d при этом не меняется.
 */


import { DICE_THICKNESS_PX } from '~/lib/game/front/3d/constants.mjs';
import { DICE_PRUNE_GRACE_FRAMES } from '~/lib/game/front/3d/constants.mjs';
import { offsetInAncestor } from '~/lib/game/front/3d/utils/dom.mjs';
import { readNodeTranslate } from '~/lib/game/front/3d/utils/dom.mjs';
import { applyControlsShellStyle } from '~/lib/game/front/3d/screen-hud.mjs';
import { bindHudInteractions } from '~/lib/game/front/3d/screen-hud.mjs';
import { loadDiceSpriteImages, readDiceSideValues } from '../domino-faces.mjs';
import { readDiceFakeValueFlags } from '../domino-faces.mjs';
import { readDiceTemplateCode } from '../domino-faces.mjs';
import { readDiceVertical } from '../domino-faces.mjs';
import { diceFaceValuesFp } from '../domino-faces.mjs';
import { paintDiceFaceCanvas } from '../domino-faces.mjs';
import { FACE_CELL_PX } from '../domino-faces.mjs';
import { applyDiceBodyHighlight } from '../dice-appearance.mjs';
import { applyDiceDeletedOpacity } from '../dice-appearance.mjs';
import { applyDiceGhostOpacity } from '../dice-appearance.mjs';
import { syncDiceFaceStateClasses } from '../dice-appearance.mjs';
import { syncDiceFaceControls } from '../dice-appearance.mjs';
import { disposeDiceMesh } from '../dice-model.mjs';

export default {
  methods: {
    /** Хук ядра: сцена готова — грузим GLB-модель и спрайты очков. */
    onSceneReady() {
      this.loadDominoModel();
      this.loadCardModel?.();
      loadDiceSpriteImages().then(() => {
        if (!this.diceItems) return;
        for (const [, item] of this.diceItems) {
          item.faceFp = '';
          if (item.mesh) item.mesh.userData.facePainted = false;
        }
      });
    },
    updateDiceHover(clientX, clientY) {
      const host = this.$refs.host;
      const hud = this.$refs.diceControlsHud;
      if (!host || !hud || !this.camera || !this.diceItems?.size || !this._raycaster) {
        this.clearDiceHover();
        return;
      }

      // Курсор над самим HUD — не сбрасываем hover
      const under = document.elementFromPoint(clientX, clientY);
      if (hud.style.display !== 'none' && under && (hud === under || hud.contains(under))) {
        this.layoutDiceControlsHud(this._hoveredDiceId);
        host.style.cursor = 'pointer';
        return;
      }

      const rect = host.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      this._hoverNdc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      this.diceBoardGroup?.updateMatrixWorld(true);
      this._raycaster.setFromCamera(this._hoverNdc, this.camera);

      const roots = [];
      for (const [id, item] of this.diceItems) {
        if (!item.mesh?.visible) continue;
        item.mesh.userData.diceItemId = id;
        roots.push(item.mesh);
      }
      const hit = this._raycaster.intersectObjects(roots, true)[0];
      let obj = hit?.object || null;
      while (obj && obj.userData?.diceItemId == null) obj = obj.parent;
      const id = obj?.userData?.diceItemId || null;
      const item = id ? this.diceItems.get(id) : null;
      const source = item?.sourceNode;

      // «Костыль»: подсвечиваем половину кости под курсором
      this.updateDiceHalfHighlight(item, hit?.point || null);

      if (!item || !source || source.classList.contains('locked')) {
        this.clearDiceHover();
        return;
      }

      // При размещении: deleted в available-зоне — показываем ghost, не controls
      if (
        this.gameCustom?.pickedDiceId &&
        source.classList.contains('deleted') &&
        source.closest('.zone.available')
      ) {
        this.clearDiceHover();
        return;
      }

      // Костяшка уже помечена к замене — менять её нечем, controls не показываем
      if (source.classList.contains('deleted') && !this.gameCustom?.pickedDiceId) {
        this.hideDiceControlsHud();
        this._hoveredDiceId = id;
        if (host) host.style.cursor = '';
        this.refreshDiceBodyHighlights();
        return;
      }

      // Рефакторинг: selectable — pointer + темнее, без controls
      if (source.classList.contains('selectable')) {
        this.hideDiceControlsHud();
        this._hoveredDiceId = id;
        host.style.cursor = 'pointer';
        this.refreshDiceBodyHighlights();
        return;
      }

      // Костяшки в руке: только pick, без rotate/delete HUD
      if (item.inHand || source.closest?.('.game-3d-hand-tray')) {
        this.hideDiceControlsHud();
        this._hoveredDiceId = id;
        host.style.cursor = 'pointer';
        this.refreshDiceBodyHighlights();
        return;
      }

      this._hoveredDiceId = id;
      host.style.cursor = 'pointer';
      this.refreshDiceBodyHighlights();
      this.layoutDiceControlsHud(id);
    },

    hideDiceControlsHud() {
      const hud = this.$refs.diceControlsHud;
      if (hud) {
        hud.style.display = 'none';
        hud.classList.remove('is-hovered');
      }
    },

    /**
     * Половины кости, доступные для выбора («Костыль»).
     * @returns {boolean[]} [левая/верхняя, правая/нижняя]
     */
    readSelectableDiceHalves(source) {
      const els = Array.from(source?.children || []).filter((el) => el.classList?.contains('el'));
      return [!!els[0]?.classList.contains('selectable'), !!els[1]?.classList.contains('selectable')];
    },

    /** Оверлеи-половинки: жёлтая для доступных сторон, зелёная — под курсором. */
    ensureDiceHalfOverlays(count) {
      const group = this.diceBoardGroup;
      if (!group) return [];
      if (!this._diceHalfOverlays) this._diceHalfOverlays = [];
      if (!this._diceHalfMatSelectable) {
        this._diceHalfMatSelectable = new THREE.MeshBasicMaterial({
          color: 0xf4e205,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
      }
      if (!this._diceHalfMatHover) {
        this._diceHalfMatHover = new THREE.MeshBasicMaterial({
          color: 0x9cff9c,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
      }
      while (this._diceHalfOverlays.length < count) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this._diceHalfMatSelectable);
        mesh.userData.ownsGeometry = true;
        mesh.renderOrder = 6;
        mesh.visible = false;
        group.add(mesh);
        this._diceHalfOverlays.push(mesh);
      }
      return this._diceHalfOverlays;
    },

    hideDiceHalfHighlight() {
      for (const mesh of this._diceHalfOverlays || []) mesh.visible = false;
      this._diceHalfHoverIndex = -1;
    },

    /** Подсветка половины кости под курсором после розыгрыша «Костыля». */
    updateDiceHalfHighlight(item, point) {
      const mesh = item?.mesh;
      const source = item?.sourceNode;
      if (!mesh || !point || !source) {
        this.hideDiceHalfHighlight();
        return;
      }
      const selectable = this.readSelectableDiceHalves(source);
      if (!selectable[0] && !selectable[1]) {
        this.hideDiceHalfHighlight();
        return;
      }

      const local = mesh.worldToLocal(point.clone());
      const vertical = !!item.vertical;
      const hovered = vertical ? (local.y > 0 ? 0 : 1) : local.x < 0 ? 0 : 1;

      const overlays = this.ensureDiceHalfOverlays(2);
      for (let i = 0; i < 2; i++) {
        const overlay = overlays[i];
        if (!overlay) continue;
        if (!selectable[i]) {
          overlay.visible = false;
          continue;
        }
        const halfW = vertical ? 1 : 0.5;
        const halfH = vertical ? 0.5 : 1;
        const cx = vertical ? 0 : i === 0 ? -0.25 : 0.25;
        const cy = vertical ? (i === 0 ? 0.25 : -0.25) : 0;
        const worldPos = mesh.localToWorld(new THREE.Vector3(cx, cy, 0.56));
        // overlay — сосед меша в том же group: переводим мировую точку в локальную
        this.diceBoardGroup?.worldToLocal(worldPos);
        overlay.position.copy(worldPos);
        // и берём ЛОКАЛЬНЫЙ поворот меша (group-поворот уже общий)
        overlay.quaternion.copy(mesh.quaternion);
        overlay.scale.set(mesh.scale.x * halfW, mesh.scale.y * halfH, 1);
        overlay.material = i === hovered ? this._diceHalfMatHover : this._diceHalfMatSelectable;
        overlay.visible = true;
      }
      this._diceHalfHoverIndex = hovered;
    },

    hideDiceValuePickerHud() {
      const hud = this.$refs.diceValuePickerHud;
      if (!hud) return;
      hud.style.display = 'none';
      hud.dataset.pickerFp = '';
    },

    /**
     * «Костыль»: выбор значения половины кости. В 3D исходный пикер лежит внутри
     * скрытого DOM-двойника кости (opacity:0, pointer-events:none), поэтому
     * показываем его клон в screen-space HUD и клики переадресуем в оригинал.
     */
    syncDiceValuePickerHud() {
      const hud = this.$refs.diceValuePickerHud;
      const host = this.$refs.host;
      if (!hud || !host || !this.active) return;

      const inner = this.$refs.boardInner;
      const handsInner = this.$refs.handsInner;
      const picker =
        inner?.querySelector('.select-side-value') ||
        handsInner?.querySelector('.select-side-value') ||
        null;
      if (!picker) {
        this.hideDiceValuePickerHud();
        return;
      }

      const diceNode = picker.closest('.domino-dice');
      const item = diceNode
        ? [...(this.diceItems?.values() || [])].find((it) => it.sourceNode === diceNode)
        : null;
      if (!item?.mesh) {
        this.hideDiceValuePickerHud();
        return;
      }

      // Экранный прямоугольник кости
      const rect = host.getBoundingClientRect();
      const plane = item.mesh.userData.facePlane || item.mesh;
      plane.updateWorldMatrix(true, false);
      const corners = [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
      ];
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const [lx, ly] of corners) {
        const v = this._hudCorner.set(lx, ly, 0).applyMatrix4(plane.matrixWorld);
        v.project(this.camera);
        const sx = (v.x * 0.5 + 0.5) * rect.width;
        const sy = (-v.y * 0.5 + 0.5) * rect.height;
        minX = Math.min(minX, sx);
        minY = Math.min(minY, sy);
        maxX = Math.max(maxX, sx);
        maxY = Math.max(maxY, sy);
      }
      const cubeH = Math.max(30, maxY - minY);
      const cx = (minX + maxX) / 2;

      const buttons = Array.from(picker.querySelectorAll(':scope > .el'));
      const scale = Math.min(0.72, Math.max(0.5, (cubeH * 1.1) / 70));

      hud.className = 'game-3d__dice-value-hud';
      hud.style.display = 'flex';
      hud.style.position = 'absolute';
      hud.style.left = `${cx}px`;
      hud.style.top = `${Math.max(50, minY - 42)}px`;
      hud.style.transform = 'translate(-50%, -50%)';
      hud.style.transformOrigin = 'center center';
      hud.style.zIndex = '30';
      hud.style.pointerEvents = 'auto';
      hud.style.background = 'rgba(20, 16, 8, 0.92)';
      hud.style.border = '2px solid #f4e205';
      hud.style.borderRadius = '8px';
      hud.style.padding = '6px';
      hud.style.gap = '4px';
      hud.style.overflow = 'visible';
      hud.style.setProperty('--hud-scale', String(scale));

      const fp = buttons.map((b) => b.getAttribute('value')).join(',');
      if (hud.dataset.pickerFp !== fp || !hud.firstElementChild) {
        hud.innerHTML = '';
        const clone = picker.cloneNode(true);
        clone.style.position = 'static';
        clone.style.top = 'auto';
        clone.style.right = 'auto';
        clone.style.height = 'auto';
        clone.style.transform = `scale(${scale})`;
        clone.style.transformOrigin = 'center center';
        hud.appendChild(clone);
        hud.dataset.pickerFp = fp;
      } else {
        const clone = hud.firstElementChild;
        clone.style.transform = `scale(${scale})`;
      }

      if (!hud.dataset.pickerBound) {
        hud.dataset.pickerBound = '1';
        hud.addEventListener('pointerdown', (e) => e.stopPropagation());
        hud.addEventListener('pointerup', (e) => e.stopPropagation());
        hud.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();
          const btn = e.target.closest('.el');
          if (!btn) return;
          const clone = hud.firstElementChild;
          if (!clone) return;
          const index = Array.from(clone.querySelectorAll(':scope > .el')).indexOf(btn);
          const src =
            this.$refs.boardInner?.querySelector('.select-side-value') ||
            this.$refs.handsInner?.querySelector('.select-side-value');
          const srcBtn = src?.querySelectorAll(':scope > .el')?.[index];
          srcBtn?.click();
        });
      }
    },

    refreshDiceBodyHighlights() {
      if (!this.diceItems) return;
      for (const [id, item] of this.diceItems) {
        const src = item.sourceNode;
        const selectable = !!src?.classList?.contains('selectable');
        const hovered = id === this._hoveredDiceId;
        const inHand = this.isHandDiceItem(item);
        applyDiceBodyHighlight(item.mesh, selectable, inHand ? hovered : hovered && selectable, {
          inHand,
          picked: inHand && !!src?.classList?.contains('picked'),
          hide: !!src?.classList?.contains('hide'),
        });
      }
    },

    isHandDiceItem(item) {
      return !!(item?.inHand || item?.sourceNode?.closest?.('.game-3d-hand-tray'));
    },

    layoutDiceControlsHud(diceId) {
      const hud = this.$refs.diceControlsHud;
      const host = this.$refs.host;
      const item = diceId ? this.diceItems?.get(diceId) : null;
      if (!hud || !host || !item?.mesh || !this.camera) {
        this.clearDiceHover();
        return;
      }

      const source = item.sourceNode;
      if (!source || source.classList.contains('locked')) {
        this.clearDiceHover();
        return;
      }

      // Рука: pick без rotate/delete
      if (this.isHandDiceItem(item)) {
        this.hideDiceControlsHud();
        return;
      }

      const plane = item.mesh.userData.facePlane;
      const rect = host.getBoundingClientRect();
      plane.updateWorldMatrix(true, false);

      const corners = [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
      ];
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const [lx, ly] of corners) {
        const v = this._hudCorner.set(lx, ly, 0).applyMatrix4(plane.matrixWorld);
        v.project(this.camera);
        const sx = (v.x * 0.5 + 0.5) * rect.width;
        const sy = (-v.y * 0.5 + 0.5) * rect.height;
        minX = Math.min(minX, sx);
        minY = Math.min(minY, sy);
        maxX = Math.max(maxX, sx);
        maxY = Math.max(maxY, sy);
      }

      const w = Math.max(40, maxX - minX);
      const h = Math.max(40, maxY - minY);
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const vertical = h > w * 1.1;

      hud.className = 'game-3d__dice-controls-hud domino-dice-3d-face is-hovered';
      applyControlsShellStyle(hud, w, h, vertical);
      hud.style.left = `${cx}px`;
      hud.style.top = `${cy}px`;
      hud.style.display = 'block';
      syncDiceFaceStateClasses(hud, source, vertical);
      syncDiceFaceControls(hud, source);
      bindHudInteractions(hud, () => this.diceItems.get(this._hoveredDiceId)?.sourceNode || null);
    },

    clearDiceHover() {
      this._hoveredDiceId = null;
      this.hideDiceControlsHud();
      this.hideDiceHalfHighlight();
      const host = this.$refs.host;
      if (host && !this._ghostZoneId) host.style.cursor = '';
      this.refreshDiceBodyHighlights();
    },

    /** Hit-test DOM доски (временно включает pointer-events). */

    findPickedDiceSource(diceId) {
      if (!diceId) return null;
      const esc =
        typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(diceId) : String(diceId).replace(/"/g, '\\"');
      return (
        document.querySelector(`.domino-dice.picked[data-dice-id="${esc}"]`) ||
        document.querySelector(`.game-3d-hand-tray .hand-dices .domino-dice[data-dice-id="${esc}"]`) ||
        document.querySelector(`.hand-dices .domino-dice[data-dice-id="${esc}"]`) ||
        document.querySelector(`.domino-dice[data-dice-id="${esc}"]`)
      );
    },

    /**
     * При выборе костяшки (pickedDiceId) — полупрозрачная GLB-модель в зоне под курсором.
     */
    updatePlacementGhost(clientX, clientY) {
      const pickedId = this.gameCustom?.pickedDiceId;
      const diceGroup = this.diceBoardGroup;
      const hostEl = this.$refs.host;
      if (!pickedId || !diceGroup || !this.dominoTemplate || !this.active) {
        this.clearPlacementGhost();
        return;
      }
      if (this._hoveredDiceId) {
        this.clearPlacementGhost();
        return;
      }

      const el = this.hitBoardElementAt(clientX, clientY);
      const zone = el?.closest?.('.zone.available') || null;
      if (!zone) {
        this.clearPlacementGhost();
        return;
      }

      const plane = zone.closest('.plane, .bridge');
      const outer = this.$refs.boardSource;
      const inner = this.$refs.boardInner;
      if (!plane || !outer || !inner) {
        this.clearPlacementGhost();
        return;
      }

      const w = zone.offsetWidth;
      const h = zone.offsetHeight;
      if (w < 4 || h < 4) {
        this.clearPlacementGhost();
        return;
      }

      const offset = offsetInAncestor(zone, plane);
      if (!offset) {
        this.clearPlacementGhost();
        return;
      }

      const ow = outer.offsetWidth || 1;
      const oh = outer.offsetHeight || 1;
      const innerLeft = parseFloat(inner.style.left) || 0;
      const innerTop = parseFloat(inner.style.top) || 0;
      const hostLeft = parseFloat(plane.style.left) || 0;
      const hostTop = parseFloat(plane.style.top) || 0;
      const rotMatch = (plane.style.transform || '').match(/rotate\((-?\d+(?:\.\d+)?)deg\)/);
      const rotDeg = rotMatch ? Number(rotMatch[1]) : 0;
      const rad = (rotDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const localCX = offset.x + w / 2;
      const localCY = offset.y + h / 2;
      const cssX = innerLeft + hostLeft + localCX * cos - localCY * sin - ow / 2;
      const cssY = innerTop + hostTop + localCX * sin + localCY * cos - oh / 2;
      const th = DICE_THICKNESS_PX;
      // Ориентация текстуры строго по aspect зоны (как у mesh.scale), не по attr руки.
      const vertical = h > w;
      const zoneId = zone.getAttribute('_id') || zone.getAttribute('code') || zone;

      this.hideDeletedDiceInZone(zone);

      let mesh = this.placementGhost;
      if (!mesh) {
        mesh = this.createDiceMesh();
        if (!mesh) return;
        mesh.userData.isPlacementGhost = true;
        diceGroup.add(mesh);
        this.placementGhost = mesh;
      }

      mesh.visible = true;
      mesh.position.set(cssX, -cssY, th / 2 + 0.5);
      mesh.rotation.set(0, 0, -rad);
      mesh.scale.set(w, h, th);
      applyDiceBodyHighlight(mesh, false, false);
      applyDiceGhostOpacity(mesh);

      const store = this.getStore?.() || {};
      const source = this.findPickedDiceSource(pickedId);
      let values = readDiceSideValues(store, pickedId, source);
      const needRotate = zoneNeedsDiceRotate(store, zoneId, values);
      if (needRotate) values = [...values].reverse();
      const template = readDiceTemplateCode(source);
      const faceFp = `${pickedId}|${values.join(',')}|${template}|${vertical ? 1 : 0}|${needRotate ? 1 : 0}`;
      if (this._ghostFaceFp !== faceFp || !mesh.userData.facePainted) {
        if (paintDiceFaceCanvas(mesh, values, template, vertical, false)) {
          this._ghostFaceFp = faceFp;
          applyDiceGhostOpacity(mesh);
        }
      }

      this._ghostZoneId = zoneId;
      if (hostEl) hostEl.style.cursor = 'pointer';
    },

    /** Скрыть deleted-костяшки в зоне под ghost-превью размещения. */
    hideDeletedDiceInZone(zone) {
      const next = new Set();
      if (!zone || !this.diceItems) {
        this.restoreGhostHiddenDice();
        return;
      }

      zone.querySelectorAll('.domino-dice.deleted').forEach((node) => {
        const diceId = node.getAttribute('data-dice-id') || '';
        let itemId = diceId ? `dice:${diceId}` : null;
        let item = itemId ? this.diceItems.get(itemId) : null;
        if (!item) {
          for (const [id, it] of this.diceItems) {
            if (it.sourceNode === node) {
              itemId = id;
              item = it;
              break;
            }
          }
        }
        if (!item?.mesh || !itemId) return;
        item.mesh.visible = false;
        next.add(itemId);
      });

      for (const id of this._ghostHiddenDiceIds || []) {
        if (next.has(id)) continue;
        const item = this.diceItems.get(id);
        if (item?.mesh) item.mesh.visible = true;
      }
      this._ghostHiddenDiceIds = next;
    },

    restoreGhostHiddenDice() {
      if (!this._ghostHiddenDiceIds?.size) return;
      for (const id of this._ghostHiddenDiceIds) {
        const item = this.diceItems?.get(id);
        if (item?.mesh) item.mesh.visible = true;
      }
      this._ghostHiddenDiceIds = new Set();
    },

    clearPlacementGhost(dispose = false) {
      this.restoreGhostHiddenDice();
      const mesh = this.placementGhost;
      if (mesh) {
        if (dispose) {
          disposeDiceMesh(mesh);
          this.diceBoardGroup?.remove(mesh);
          this.placementGhost = null;
        } else {
          mesh.visible = false;
        }
      }
      this._ghostZoneId = null;
      this._ghostFaceFp = '';
      const host = this.$refs.host;
      if (host && !this._hoveredDiceId) host.style.cursor = '';
    },


    pickDiceSourceAt(clientX, clientY) {
      return this.pickDiceHitAt(clientX, clientY)?.source || null;
    },

    /** Отправить новое положение костяшки в руке (видят все игроки). */
    sendHandItemMove(itemId, left, top) {
      if (!itemId) return;
      const request = this.handleGameApi?.({
        name: 'moveHandItem',
        data: { itemId, left, top },
      });
      request?.catch?.(() => {
        /* ошибку покажет общий prettyAlert из handleGameApi */
      });
    },

    /**
     * Raycast по костяшкам: возвращает и DOM-источник, и точку попадания —
     * по ней определяется, какая половина кости нажата (карта «Костыль»).
     */
    pickDiceHitAt(clientX, clientY) {
      const host = this.$refs.host;
      if (!host || !this.camera || !this.diceItems?.size || !this._raycaster) return null;
      if (!this.setHoverNdc(clientX, clientY)) return null;
      this.diceBoardGroup?.updateMatrixWorld(true);
      this._raycaster.setFromCamera(this._hoverNdc, this.camera);
      const roots = [];
      for (const [id, item] of this.diceItems) {
        if (!item.mesh?.visible) continue;
        item.mesh.userData.diceItemId = id;
        roots.push(item.mesh);
      }
      const hit = this._raycaster.intersectObjects(roots, true)[0];
      let obj = hit?.object || null;
      while (obj && obj.userData?.diceItemId == null) obj = obj.parent;
      const id = obj?.userData?.diceItemId;
      const item = id ? this.diceItems.get(id) : null;
      const source = item?.sourceNode || null;
      if (
        source &&
        this.gameCustom?.pickedDiceId &&
        source.classList.contains('deleted') &&
        source.closest('.zone.available')
      ) {
        return null;
      }
      return { id, item, source, object: obj, point: hit?.point || null };
    },

    /**
     * Клик по 3D-кости: если у половины активен выбор («Костыль»), кликаем по
     * конкретному `.el`, а не по корню — иначе сработает pickDice/chooseDice.
     */
    dispatchDiceClick(hit, clientX, clientY) {
      const { item, source } = hit;
      let target = source;
      if (item?.mesh && hit.point) {
        const faceEls = Array.from(source.children).filter((el) => el.classList?.contains('el'));
        if (faceEls.length === 2) {
          const local = item.mesh.worldToLocal(hit.point.clone());
          const index = item.vertical ? (local.y > 0 ? 0 : 1) : (local.x < 0 ? 0 : 1);
          const face = faceEls[index];
          if (face && face.classList.contains('selectable')) target = face;
        }
      }
      target.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX, clientY })
      );
    },

    async loadDominoModel() {
      try {
        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync(dominoGlbUrl);
        const root = gltf.scene || gltf.scenes?.[0];
        if (!root) return;
        const whiteMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.28,
          metalness: 0,
          emissive: 0xffffff,
          emissiveIntensity: 0.22,
          envMapIntensity: 0,
        });
        whiteMat.userData.ownsMaterial = true;
        root.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = false;
          o.receiveShadow = false;
          if (Array.isArray(o.material)) {
            o.material.forEach((m) => m?.dispose?.());
          } else {
            o.material?.dispose?.();
          }
          o.material = whiteMat;
        });
        this.dominoWhiteMat = whiteMat;
        this.dominoTemplate = root;
        if (this.active) this.syncDiceBoxes();
      } catch (err) {
        console.warn('[Game3D] failed to load domino.glb', err);
      }
    },

    createDiceMesh() {
      if (!this.dominoTemplate) return null;
      const root = new THREE.Group();
      const model = this.dominoTemplate.clone(true);
      const mat =
        this.dominoWhiteMat?.clone() ||
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.28,
          metalness: 0,
          emissive: 0xffffff,
          emissiveIntensity: 0.22,
        });
      mat.color.set(0xffffff);
      mat.emissive?.set?.(0xffffff);
      if (mat.emissiveIntensity != null) mat.emissiveIntensity = 0.22;
      mat.roughness = 0.28;
      mat.transparent = true;
      mat.opacity = 1;
      mat.depthWrite = true;
      mat.userData = { ...(mat.userData || {}), ownsMaterial: true };
      model.traverse((o) => {
        if (!o.isMesh) return;
        o.material = mat;
      });
      root.add(model);
      root.userData.model = model;
      root.userData.bodyMat = mat;

      // Верхняя грань с очками — CanvasTexture (не CSS3D: там ломались 2+ костяшки)
      const faceCanvas = document.createElement('canvas');
      faceCanvas.width = FACE_CELL_PX * 2;
      faceCanvas.height = FACE_CELL_PX;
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
        opacity: 1,
        side: THREE.DoubleSide,
      });
      faceMat.userData = { ownsMaterial: true };
      const faceGeom = new THREE.PlaneGeometry(1, 1);
      const facePlane = new THREE.Mesh(faceGeom, faceMat);
      facePlane.userData.ownsGeometry = true;
      // Локально поверх unit-модели; scale корня = (w,h,th)
      facePlane.position.set(0, 0, 0.5 + 0.03);
      root.add(facePlane);
      root.userData.faceCanvas = faceCanvas;
      root.userData.faceTex = faceTex;
      root.userData.facePlane = facePlane;
      root.userData.facePainted = false;

      return root;
    },


    syncDiceBoxes() {
      const outer = this.$refs.boardSource;
      const inner = this.$refs.boardInner;
      const diceGroup = this.diceBoardGroup;
      if (!outer || !inner || !diceGroup || !this.diceItems) return;
      if (!this.dominoTemplate) return;

      if (!this.gameCustom?.pickedDiceId && this.placementGhost?.visible) {
        this.clearPlacementGhost();
      }

      const store = this.getStore?.() || {};
      const ow = outer.offsetWidth || 1;
      const oh = outer.offsetHeight || 1;
      const innerLeft = parseFloat(inner.style.left) || 0;
      const innerTop = parseFloat(inner.style.top) || 0;
      const th = DICE_THICKNESS_PX;
      const used = new Set();
      const zoneStack = new Map();

      const handsInner = this.$refs.handsInner;
      const diceNodes = [
        ...inner.querySelectorAll(
          '.plane .domino-dice, .bridge .domino-dice, .game-3d-hand-tray .domino-dice'
        ),
        ...(handsInner
          ? handsInner.querySelectorAll('.game-3d-hand-tray .domino-dice')
          : []),
      ];
      diceNodes.forEach((node, i) => {
        if (node.classList.contains('domino-dice-3d-face')) return;
        // Кости внутри preview-плоскости — это копия блока под курсором, не настоящая фигура.
        if (node.closest('.preview')) return;
        if (window.getComputedStyle(node).display === 'none') return;

        const host = node.closest('.plane, .bridge, .game-3d-hand-tray');
        if (!host) return;

        const zone = node.closest('.zone');
        // Несколько костяшек в одной зоне (удалённая + замена) — раскладываем по высоте
        let stackIndex = 0;
        if (zone) {
          stackIndex = zoneStack.get(zone) || 0;
          zoneStack.set(zone, stackIndex + 1);
        }
        const diceId = node.getAttribute('data-dice-id') || '';
        const w = node.offsetWidth;
        const h = node.offsetHeight;
        const vertical = readDiceVertical(node, zone, w, h);
        const inHand = host.classList.contains('game-3d-hand-tray');
        const id = diceId
          ? `${inHand ? 'hand-dice' : 'dice'}:${diceId}`
          : `${host.id || 'h'}-${zone?.getAttribute('_id') || zone?.getAttribute('code') || 'z'}-${
              node.getAttribute('code') || i
            }`;

        if (w < 4 || h < 4) {
          if (this.diceItems.has(id)) used.add(id);
          return;
        }

        const offset = offsetInAncestor(node, host);
        if (!offset) {
          if (this.diceItems.has(id)) used.add(id);
          return;
        }

        // Свободное смещение внутри руки (drag по столу): CSS-свойство translate
        const nodeTranslate = readNodeTranslate(node);
        offset.x += nodeTranslate.x;
        offset.y += nodeTranslate.y;

        const hostLeft = parseFloat(host.style.left) || 0;
        const hostTop = parseFloat(host.style.top) || 0;
        const rotMatch = (host.style.transform || '').match(/rotate\((-?\d+(?:\.\d+)?)deg\)/);
        const rotDeg = rotMatch ? Number(rotMatch[1]) : 0;
        const rad = (rotDeg * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const localCX = offset.x + w / 2;
        const localCY = offset.y + h / 2;
        let cssX;
        let cssY;
        if (inHand) {
          // Лоток руки: transform-origin center — крутим относительно центра, как CSS
          const hostW = host.offsetWidth || 1;
          const hostH = host.offsetHeight || 1;
          const dx = localCX - hostW / 2;
          const dy = localCY - hostH / 2;
          cssX = innerLeft + hostLeft + hostW / 2 + dx * cos - dy * sin - ow / 2;
          cssY = innerTop + hostTop + hostH / 2 + dx * sin + dy * cos - oh / 2;
        } else {
          cssX = innerLeft + hostLeft + localCX * cos - localCY * sin - ow / 2;
          cssY = innerTop + hostTop + localCX * sin + localCY * cos - oh / 2;
        }

        used.add(id);

        node.classList.add('domino-dice-3d-src-hidden');
        node.classList.remove('domino-dice-3d-elevated');
        node.style.transform = '';
        node.style.pointerEvents = '';

        let item = this.diceItems.get(id);
        const sizeKey = `${Math.round(w)}|${Math.round(h)}|${th}`;

        if (!item || item.sizeKey !== sizeKey || !item.mesh) {
          if (item?.mesh) {
            disposeDiceMesh(item.mesh);
            diceGroup.remove(item.mesh);
          }

          const mesh = this.createDiceMesh();
          if (!mesh) return;
          diceGroup.add(mesh);

          item = { mesh, sizeKey, missingFrames: 0, faceFp: '', sourceNode: node, inHand };
          this.diceItems.set(id, item);
        }

        item.missingFrames = 0;
        item.sourceNode = node;
        item.inHand = inHand;
        item.vertical = vertical;

        const values = readDiceSideValues(store, diceId, node);
        const template = readDiceTemplateCode(node);
        const locked = node.classList.contains('locked');
        const selectable = node.classList.contains('selectable');
        // deleted: true в store → класс; также data на случай mid-patch
        const deleted =
          node.classList.contains('deleted') ||
          !!(diceId && store.dice?.[diceId]?.deleted);
        const fakeFlags = readDiceFakeValueFlags(store, diceId, node);

        item.mesh.position.set(cssX, -cssY, th / 2 + (stackIndex || 0) * (th * 0.6));
        // CSS rotate() по часовой; Three.js rotation.z — против часовой → инверсия.
        // Иначе на plane rotate90/270 половины очков меняются местами относительно 2D.
        item.mesh.rotation.set(0, 0, -rad);
        // Помеченная к удалению костяшка в 3D уменьшается так же, как в 2D (scale 0.5).
        const scaleK = deleted ? 0.5 : 1;
        item.mesh.scale.set(w * scaleK, h * scaleK, th);
        // deleted + уже лежит замена → не показываем удалённую (в т.ч. после optimistic / до конца события)
        const zoneHasReplacement =
          !!deleted &&
          !!zone &&
          Array.from(zone.querySelectorAll('.domino-dice')).some(
            (el) =>
              el !== node &&
              !el.classList.contains('deleted') &&
              !el.classList.contains('domino-dice-3d-face')
          );
        item.mesh.visible = !this._ghostHiddenDiceIds?.has(id) && !zoneHasReplacement;
        item.mesh.userData.diceItemId = id;

        const hidden = node.classList.contains('hide');
        applyDiceBodyHighlight(item.mesh, selectable, this._hoveredDiceId === id && (selectable || inHand), {
          inHand,
          picked: inHand && node.classList.contains('picked'),
          hide: hidden,
        });
        applyDiceDeletedOpacity(item.mesh, deleted, locked);

        const faceFp = `${diceFaceValuesFp(store, diceId, node, vertical)}|h${hidden ? 1 : 0}`;
        if (item.faceFp !== faceFp || !item.mesh.userData.facePainted) {
          if (paintDiceFaceCanvas(item.mesh, values, template, vertical, locked, fakeFlags, hidden)) {
            item.faceFp = faceFp;
          }
        }
        // После paint снова зафиксировать opacity корпуса (paint не трогает body)
        applyDiceDeletedOpacity(item.mesh, deleted, locked);
      });

      if (this._hoveredDiceId && !used.has(this._hoveredDiceId)) {
        this.clearDiceHover();
      } else if (this._hoveredDiceId) {
        const hovered = this.diceItems.get(this._hoveredDiceId);
        const src = hovered?.sourceNode;
        if (src?.classList.contains('selectable') || this.isHandDiceItem(hovered)) {
          this.hideDiceControlsHud();
        } else if (src && !src.classList.contains('locked')) {
          this.layoutDiceControlsHud(this._hoveredDiceId);
        } else {
          // Кость заблокирована (locked) или исчезла — HUD не должен висеть и кликаться.
          this.hideDiceControlsHud();
        }
      }

      for (const [id, item] of this.diceItems) {
        if (used.has(id)) continue;
        // Сразу прячем: иначе очки старой (deleted) костяшки висят поверх новой
        // всё время DICE_PRUNE_GRACE_FRAMES после optimistic replace.
        if (item.mesh) item.mesh.visible = false;
        item.missingFrames = (item.missingFrames || 0) + 1;
        if (item.missingFrames < DICE_PRUNE_GRACE_FRAMES) continue;
        if (item.mesh) {
          disposeDiceMesh(item.mesh);
          diceGroup.remove(item.mesh);
        }
        this.diceItems.delete(id);
      }

      // «Костыль»: пикер значения показываем клоном в screen-space HUD
      this.syncDiceValuePickerHud?.();
    },

    bindElevatedDicePointer(node) {
      if (node.dataset.elevPtrBound) return;
      const onPointerDown = (e) => e.stopPropagation();
      node.addEventListener('pointerdown', onPointerDown);
      node._elevPtrDown = onPointerDown;
      node.dataset.elevPtrBound = '1';
    },

    unbindElevatedDicePointer(node) {
      if (!node?._elevPtrDown) return;
      node.removeEventListener('pointerdown', node._elevPtrDown);
      delete node._elevPtrDown;
      delete node.dataset.elevPtrBound;
    },


    clearDiceItems() {
      if (!this.diceItems) return;
      this.clearDiceHover();
      this.clearPlacementGhost(true);
      // Оверлеи половин кости («Костыль») — свои геометрии и общие материалы
      for (const mesh of this._diceHalfOverlays || []) {
        this.diceBoardGroup?.remove(mesh);
        mesh.geometry?.dispose?.();
      }
      this._diceHalfOverlays = [];
      this._diceHalfMatSelectable?.dispose?.();
      this._diceHalfMatSelectable = null;
      this._diceHalfMatHover?.dispose?.();
      this._diceHalfMatHover = null;
      for (const [, item] of this.diceItems) {
        const src = item.sourceNode;
        if (src) {
          src.classList.remove('domino-dice-3d-elevated', 'domino-dice-3d-src-hidden');
          src.style.transform = '';
          src.style.pointerEvents = '';
          this.unbindElevatedDicePointer?.(src);
        }
        if (item.mesh) {
          disposeDiceMesh(item.mesh);
          this.diceBoardGroup?.remove(item.mesh);
        }
      }
      this.diceItems.clear();
    },

  },
};
