<template>
  <div ref="host" class="game-3d" :class="{ active }">
    <canvas ref="canvas" class="game-3d__canvas" />
    <div ref="css3d" class="game-3d__css3d" />
    <!-- GLB-домино над CSS3D-доской; очки — CanvasTexture на модели -->
    <canvas ref="diceCanvas" class="game-3d__dice-canvas" />
    <!--
      Корневой узел CSS3DObject НЕ должен иметь CSS transform —
      иначе Vue/style затирает matrix3d от Three.js.
    -->
    <div ref="boardSource" class="game-3d__board-source">
      <div ref="boardInner" class="game-3d__board-inner gp-content">
        <slot />
      </div>
    </div>
    <!--
      Рука — отдельный CSS3D-слой выше canvas костяшек (GLB): карты должны
      перекрывать кости, когда лежат к камере ближе (как в лотке внизу стола).
    -->
    <div ref="hands3d" class="game-3d__hands3d" />
    <div
      v-if="$scopedSlots.hand || $slots.hand"
      ref="handsSource"
      class="game-3d__hands-source"
    >
      <div ref="handsInner" class="game-3d__hands-inner">
        <!-- Рука на плоскости стола (CSS3D), костяшки поднимаются в GLB -->
        <div class="game-3d-hands">
          <slot name="hand" />
        </div>
      </div>
    </div>
    <!-- Screen-space controls (CSS3D :hover на нескольких объектах не работает) -->
    <div
      ref="diceControlsHud"
      class="game-3d__dice-controls-hud"
      style="display: none"
    />
    <!-- Выбор значения половины кости (карта «Костыль»): источник скрыт, показываем клоном -->
    <div
      ref="diceValuePickerHud"
      class="game-3d__dice-value-hud"
      style="display: none"
    />
    <div class="game-3d__hud">
      <div class="game-3d__hint">ЛКМ — камера · Колесо — масштаб · ПКМ — сдвиг</div>
    </div>
  </div>
</template>

<script>
import { inject } from 'vue';

import coreConfigMixin from '~/lib/game/front/3d/mixins/config.mjs';
import sceneMixin from '~/lib/game/front/3d/mixins/scene.mjs';
import boxesMixin from '~/lib/game/front/3d/mixins/boxes.mjs';
import layoutMixin from '~/lib/game/front/3d/mixins/layout.mjs';
import slotsMixin from '~/lib/game/front/3d/mixins/slots.mjs';
import pointerMixin from '~/lib/game/front/3d/mixins/pointer.mjs';
import diceMixin from './3d/mixins/dice.mjs';
import cardMixin from './3d/mixins/card.mjs';
import { createRelease3dConfig } from './3d/config.mjs';

/**
 * 3D-поле игры «Релиз»: тонкая оболочка.
 *
 * Вся инфраструктура — в lib/game/front/3d (переиспользуется другими играми),
 * специфика «Релиза» (домино, зоны, лотки рук) — в ./3d.
 * Компонент склеивает миксины и передаёт им конфигурацию this.g3d.
 */
export default {
  name: 'Game3D',
  mixins: [coreConfigMixin, sceneMixin, boxesMixin, layoutMixin, slotsMixin, pointerMixin, diceMixin, cardMixin],
  props: {
    active: { type: Boolean, default: false },
  },
  setup() {
    return inject('gameGlobals');
  },
  data() {
    return {
      rafId: 0,
      resizeObserver: null,
      g3d: createRelease3dConfig(),
    };
  },
  watch: {
    active(val) {
      if (val) {
        this.$nextTick(() => {
          this.attachBoard();
          this.resize();
          this.startLoop();
          setTimeout(() => this.layoutBoard(), 50);
          setTimeout(() => this.layoutBoard(), 300);
        });
      } else {
        this.stopLoop();
      }
    },
  },
  mounted() {
    this.initScene();
    // Кнопка «центровка» в 2D-GUI сбрасывает и камеру 3D
    this._onResetCamera = () => this.resetCamera();
    this.$root.$on('game3d:reset-camera', this._onResetCamera);
    if (this.active) {
      this.$nextTick(() => {
        this.attachBoard();
        this.startLoop();
        setTimeout(() => this.layoutBoard(), 50);
      });
    }
  },
  beforeDestroy() {
    if (this._onResetCamera) {
      this.$root.$off('game3d:reset-camera', this._onResetCamera);
      this._onResetCamera = null;
    }
    this.stopLoop();
    this.disposeScene();
  },
};
</script>


<style lang="scss">
.game-3d {
  position: absolute;
  inset: 0;
  z-index: 1;
  overflow: hidden;
  pointer-events: none;
  opacity: 0;

  &.active {
    pointer-events: auto;
    opacity: 1;
  }

  &__canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
    z-index: 0;
  }

  &__css3d {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    overflow: hidden;
  }

  &__dice-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    pointer-events: none;
    z-index: 2;
  }

  /* Слой руки выше canvas костяшек: карты перекрывают кости, когда ближе к камере */
  &__hands3d {
    position: absolute;
    inset: 0;
    z-index: 3;
    pointer-events: none;
    overflow: hidden;
  }

  &__hands-source {
    position: absolute;
    left: 0;
    top: 0;
    pointer-events: none;
    transform-style: preserve-3d;
  }

  &__hands-inner {
    position: absolute;
    left: 0;
    top: 0;
    transform-style: preserve-3d;

    .domino-dice-3d-src-hidden {
      opacity: 0 !important;
      pointer-events: none !important;
    }
  }

  &__dice-controls-hud {
    position: absolute;
    z-index: 5;
    pointer-events: auto;
  }

  &__board-source {
    position: absolute;
    left: 0;
    top: 0;
    pointer-events: none;
    transform-style: preserve-3d;
  }

  &__board-inner {
    position: absolute;
    left: 0;
    top: 0;
    transform-style: preserve-3d;

    .domino-dice-3d-src-hidden {
      opacity: 0 !important;
      pointer-events: none !important;
    }

    .domino-dice-3d-elevated {
      /* legacy class, больше не используется как основной путь */
      opacity: 1 !important;
    }
  }

  &__hud {
    position: absolute;
    left: 50%;
    top: 12px;
    bottom: auto;
    transform: translateX(-50%);
    z-index: 4;
    pointer-events: none;
  }

  &__hint {
    color: rgba(255, 255, 255, 0.5);
    font-size: 12px;
    text-shadow: 0 1px 4px #000;
  }
}

/* Рука на плоскости CSS3D-стола (не screen-space HUD) */
.game-3d-hands {
  pointer-events: none;
  /* Цепочка preserve-3d нужна, чтобы translateZ карт в лотке реально поднимал
     карты над плоскостью стола (иначе браузер сплющивает 3D-трансформ) */
  transform-style: preserve-3d;
}

/* GLB-карта рисуется в WebGL; DOM-карта — только источник позиции/лица */
.card-3d-src-hidden,
.card-3d-src-hidden * {
  opacity: 0 !important;
  pointer-events: none !important;
}

.game-3d-hand-tray {
  box-sizing: border-box;
  pointer-events: none;
  z-index: 2;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 8px 16px 12px;
  /* Рука теперь в отдельном слое ВЫШЕ костяшек: полупрозрачная подложка лотка
     затемняла бы GLB-кости, поэтому в 3D-режиме она прозрачная */
  background: transparent;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  transform-style: preserve-3d;

  &:has(.player.hand-empty) {
    display: none;
  }

  .player.hand-only {
    width: 100%;
    height: 100%;
    pointer-events: none;
    transform-style: preserve-3d;

    > .inner-content {
      position: relative !important;
      left: auto !important;
      right: auto !important;
      bottom: auto !important;
      height: 100% !important;
      width: 100% !important;
      max-width: none !important;
      justify-content: flex-end !important;
      align-items: center !important;
      flex-direction: column !important;
      pointer-events: auto;
      transform-style: preserve-3d;
    }

    .player-hands {
      position: relative !important;
      height: auto !important;
      width: 100% !important;
      max-width: none !important;
      justify-content: center !important;
      align-items: center;
      flex-direction: column !important;
      flex-wrap: nowrap;
      pointer-events: auto;
      transform-style: preserve-3d;
    }

    .hand-planes {
      margin: 0 !important;
      height: auto;
      transform: scale(0.45);
      transform-origin: center bottom;
    }

    .hand-dices-list {
      height: auto;
      width: 100% !important;
      flex-direction: row !important;
      flex-wrap: nowrap;
      justify-content: center;
      align-items: flex-end;
    }

    .hand-dices-list > .hand-dices-list-content {
      width: max-content !important;
      height: 150px !important;
      position: relative;
      flex-shrink: 0;
    }

    .hand-dices {
      position: relative !important;
      left: auto !important;
      right: auto !important;
      bottom: auto !important;
      height: 140px !important;
      width: max-content !important;
      transform: none !important;
      transform-origin: center bottom;
      justify-content: center !important;
      align-items: flex-end !important;
      gap: 10px;
      pointer-events: auto;
    }

    .hand-cards-list {
      position: relative;
      max-height: none !important;
      overflow: visible !important;
      pointer-events: auto;
      padding-top: 12px;
      margin: 0 !important;
      transform-style: preserve-3d;
      /* Карты подняты на CARD_LIFT_PX над плоскостью стола; переменную ставит
         3D-слой (scene.mjs), чтобы подъём карт и коробок менялся одним значением */
      transform: translateZ(var(--g3d-card-lift, 0px));
    }

    .hand-cards {
      max-height: none !important;
      overflow: visible !important;
      flex-direction: row !important;
      flex-wrap: wrap !important;
      justify-content: center;
      gap: 8px !important;
      margin: 0 auto !important;
      /* 5 карт по 120px + 4 промежутка по 8px */
      max-width: 632px !important;

      > .card-event {
        margin-top: 0 !important;
        flex-shrink: 0;
        /* В 3D объём даёт WebGL-коробка; CSS-тень рисовалась бы плоским чёрным
           пятном на плоскости доски — выглядела как «карта ниже стола» */
        box-shadow: none;
      }

      > .card-event.selected {
        transform: translateY(-24px);
        z-index: 3;
      }
    }

    &:not(.iam) {
      position: relative !important;
      margin: 0 !important;

      > .inner-content {
        flex-direction: column !important;
        align-items: center !important;
        justify-content: flex-end !important;
      }

      .player-hands {
        justify-content: center !important;
        align-items: center !important;
        width: 100% !important;
      }

      .hand-cards-list {
        width: auto !important;
        order: 0 !important;
      }

      .hand-cards {
        scale: 1 !important;
        transform-origin: center bottom;
      }
    }
  }
}

/* Screen-space controls поверх 3D (не CSS3D) */
.domino-dice-3d-face {
  > .controls {
    display: none;
    align-items: center;
    justify-content: space-around;
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    background: green;
    opacity: 0.9;
    color: white;
    z-index: 2;
    border-radius: 16px;
    pointer-events: auto;
    box-sizing: border-box;
  }

  &.vertical > .controls {
    flex-wrap: wrap;
  }

  &.vertical > .controls > .control {
    height: 33.333%;
  }

  &.is-hovered:not(.selectable):not(.locked) > .controls {
    display: flex;
  }

  > .controls > .control {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  > .controls > .control > svg {
    width: 50%;
    height: 50%;
  }

  > .controls > .control:not(.disabled):hover > svg {
    color: white !important;
  }

  > .controls > .control.hidden,
  > .controls > .control.fake-rotate {
    display: none !important;
  }

  > .controls > .control.disabled {
    cursor: default;
  }
}

.mobile-view .game-3d__hint {
  display: none;
}
</style>
