<template>
  <div
    v-if="player._id || viewer._id"
    :class="[
      'player',
      ...customClass,
      iam ? 'iam' : '',
      handOnly ? 'hand-only' : '',
      handOnly && hasPlaneInHand ? 'hand-empty' : '',
      player.active && player.ready ? 'active' : '',
      !player.ready ? 'not-ready' : '',
    ]"
  >
    <div class="inner-content" :style="{ justifyContent: handOnly ? 'center' : 'flex-end' }">
      <div
        class="player-hands"
        v-if="game.status != 'WAIT_FOR_PLAYERS'"
        :style="{
          justifyContent: handOnly ? 'center' : 'flex-end',
          maxWidth: handOnly ? 'none' : state.innerWidth - 200 + 'px',
        }"
      >
        <div
          v-if="hasPlaneInHand && !handOnly"
          class="hand-planes"
          :style="{
            ...(handOnly
              ? {}
              : iam
                ? { marginRight: state.isPortrait ? '-120px' : Math.max(500, 70 * planeInHandIds.length) + 'px' }
                : { marginLeft: (state.isPortrait ? -1 : 1) * Math.max(150, 20 * planeInHandIds.length) + 'px' }),
          }"
        >
          <plane
            v-if="iam && player.eventData?.fakePlaneAddBtn"
            :key="'fake'"
            :planeId="'fake'"
            :inHand="true"
            :class="['in-hand', 'add-block-action']"
          />
          <plane v-for="id in planeInHandIds" :key="id" :planeId="id" :inHand="true" :class="['in-hand']" />
        </div>

        <div v-if="!hasPlaneInHand" class="hand-dices-list">
          <div v-for="deck in dominoDecks" :key="deck._id" class="hand-dices-list-content">
            <div v-if="handOnly || iam || showDecks || !state.isPortrait" class="hand-dices">
              <dice
                v-for="id in Object.keys(deck.itemMap)"
                :key="id"
                :diceId="id"
                :inHand="true"
                :iam="iam"
                :gameId="player.gameId"
                :style="handOffsetStyle(id)"
              />
              <card v-if="iam && deck.subtype === 'teamlead'" :cardData="{ name: 'teamlead' }" />
              <card v-if="iam && deck.subtype === 'flowstate'" :cardData="{ name: 'flowstate' }" />
            </div>
          </div>
        </div>
        <div
          v-if="
            handOnly
              ? !hasPlaneInHand && cardsVisibleForViewer
              : ((iam && gameCustom.viewerState.showCards[player._id] !== false && (showCards || !showIamCardToggle)) ||
                  (gameState.viewerMode && gameCustom.viewerState.showCards[player._id] === true)) &&
                !hasPlaneInHand &&
                !state.isPortrait
          "
          class="hand-cards-list"
          @pointerdown="onHandCardPointerDown"
          :style="
            gameState.viewerMode
              ? {
                  width: handCardsWidth !== 'auto' ? parseInt(handCardsWidth) * 0.5 + 'px' : 'auto',
                  marginRight: '15px',
                }
              : {}
          "
          ref="scrollbar"
        >
          <div v-for="deck in cardDecks" :key="deck._id" class="hand-cards" :style="{ width: handCardsWidth }">
            <card
              v-for="id in Object.keys(deck.itemMap)"
              :key="id"
              :cardId="id"
              :canPlay="iam && sessionPlayerIsActive()"
              :style="handOffsetStyle(id)"
            />
          </div>
        </div>
      </div>

      <div v-if="!handOnly" class="tutorial-show-flex player-hands">
        <div class="hand-dices-list">
          <div class="hand-dices-list-content">
            <div class="hand-dices" :style="{ marginLeft: '20px' }">
              <dice v-if="!iam" :diceId="'fake'" />
              <dice v-if="!iam" :diceId="'fake'" />
              <dice v-if="!iam" :diceId="'fake'" />
              <dice v-if="!iam" :diceId="'fake'" />
            </div>
          </div>
        </div>
      </div>

      <template v-if="!handOnly">
        <div v-if="showIamCardToggle" class="iam-card-toggle" :style="cardEventCustomStyle" @click="toggleShowCards">
          <div>{{ mainCardDeckItemsCount }}</div>
        </div>
        <div class="workers">
          <div class="player-code">{{ player.code }}<br />{{ player._id }}</div>
          <card-worker
            :playerId="playerId"
            :viewerId="viewerId"
            :iam="iam"
            :showControls="showControls"
            :dominoDeckCount="mainDominoDeckItemsCount"
            :cardDeckCount="mainCardDeckItemsCount"
          />
        </div>
        <div
          v-if="iam"
          :class="[
            'player-helper',
            player.staticHelper?.text ? 'new-tutorial' : '',
            helperChecked ? 'helper-checked' : '',
          ]"
        >
          <dialog-helper
            v-if="iam && player.staticHelper"
            style="display: block"
            :dialogStyle="{}"
            :customData="player.staticHelper"
          />
        </div>
      </template>
    </div>
  </div>
</template>

<script>
import { inject } from 'vue';
import { PerfectScrollbar } from 'vue2-perfect-scrollbar';

import card from './card.vue';
import plane from './plane.vue';
import dice from './dice.vue';
import cardWorker from './cardWorker.vue';
import dialogHelper from '~/lib/helper/front/components/dialog.vue';

export default {
  components: {
    PerfectScrollbar,
    plane,
    dice,
    card,
    cardWorker,
    dialogHelper,
  },
  props: {
    customClass: Array,
    playerId: String,
    viewerId: String,
    iam: Boolean,
    showControls: Boolean,
    /** Только рука (для дубля на 3D-столе) */
    handOnly: Boolean,
  },
  data() {
    return { helperVisible: false, helperChecked: false, showCards: false };
  },
  watch: {
    mainCardDeckItemsCount: function () {
      this.$nextTick(() => {
        const scrollbar = this.$refs.scrollbar;
        if (!scrollbar) return; // !!! тут соперник - нужно поправить логику
        scrollbar.scrollTo({ top: 1000000 }); // просто высоты экрана может быть не достаточно при большом количестве карт в руке
      });
    },
    'player.staticHelper.text': function (val) {
      if (val) this.helperChecked = false;
    },
    'player.staticHelper': function (val) {
      if (val) this.helperChecked = false;
    },
  },

  setup() {
    return inject('gameGlobals');
  },
  computed: {
    state() {
      return this.$root.state || {};
    },
    store() {
      return this.getStore();
    },
    game() {
      return this.getGame(this.player.gameId);
    },
    player() {
      return this.store.player?.[this.playerId] || { eventData: {} };
    },
    viewer() {
      return this.store.viewer?.[this.viewerId] || {};
    },
    /**
     * Видны ли карты этого игрока в 3D-лотке.
     * В обычной игре — да (лоток заменяет 2D-руку), в viewer-режиме — только
     * если зритель включил показ карт этому игроку (как в 2D).
     */
    cardsVisibleForViewer() {
      if (!this.gameState.viewerMode) return true;
      const showMap = this.gameCustom?.viewerState?.showCards || {};
      return showMap[this.player._id] === true;
    },
    dominoDecks() {
      const decks = this.deckIds.map((id) => this.store.deck?.[id] || { itemMap: {} });

      if (!this.game.merged || this.game.gameConfig !== 'cooperative') {
        const result = decks.filter((deck) => deck.type === 'domino') || [];
        return result.sort((deck) => (deck.subtype ? -1 : 1));
      }

      // сделано не через player.active, чтобы рука не исчезала после окончания хода
      if (this.game.roundActivePlayerId !== this.playerId) return [];

      const gameDecks = Object.keys(this.game.deckMap).map((id) => this.store.deck?.[id] || { itemMap: {} });
      const commonDecks = gameDecks.filter((deck) => deck.subtype === 'common');
      const result = [...commonDecks, ...decks].filter((deck) => deck.type === 'domino' && deck.subtype) || [];
      return result.sort((deck) => (deck.subtype !== 'common' ? -1 : 1));
    },
    cardDecks() {
      const decks = this.deckIds.map((id) => this.store.deck?.[id] || { itemMap: {} });

      if (!this.game.merged || this.game.gameConfig !== 'cooperative') {
        return decks.filter((deck) => deck.type === 'card') || [];
      }

      // сделано не через player.active, чтобы рука не исчезала после окончания хода
      if (this.game.roundActivePlayerId !== this.playerId) return [];

      const gameDecks = Object.keys(this.game.deckMap).map((id) => this.store.deck?.[id] || {});
      const commonDecks = gameDecks.filter((deck) => deck.subtype === 'common');
      return [...commonDecks, ...decks].filter((deck) => deck.type === 'card' && deck.subtype) || [];
    },
    mainDominoDeckItemsCount() {
      return Object.keys(this.dominoDecks[0]?.itemMap || {}).length || 0;
    },
    mainCardDeckItemsCount() {
      return Object.keys(this.cardDecks[0]?.itemMap || {}).length || 0;
    },
    deckIds() {
      return Object.keys(this.player.deckMap || {});
    },
    planeInHandIds() {
      return Object.keys(
        this.deckIds.map((id) => this.store.deck?.[id]).find((deck) => deck.type === 'plane')?.itemMap || {}
      )
        .map((id) => (this.store.plane?.[id] ? id : 'fake' + id))
        .sort(
          (a, b) =>
            (this.store.plane?.[a]?.customClass?.includes('card-plane') ? 1 : 0) -
            (this.store.plane?.[b]?.customClass?.includes('card-plane') ? 1 : 0)
        );
    },
    hasPlaneInHand() {
      return this.planeInHandIds.length > 0;
    },
    sessionPlayerEventData() {
      return this.sessionPlayer().eventData;
    },
    showDecks() {
      return this.sessionPlayerIsActive() && this.sessionPlayerEventData.player?.[this.playerId]?.showDecks;
    },
    handCardsWidth() {
      const count = this.mainCardDeckItemsCount;
      if (this.handOnly) {
        const cardWidth = 120;
        const gap = 8;
        const perRow = 5;
        const cols = Math.min(perRow, Math.max(count, 0));
        return cols > 0 ? `${cols * cardWidth + (cols - 1) * gap}px` : 'auto';
      }

      const cardWidth = 130;
      const maxCardStack = 4;
      const columns = Math.ceil(count / maxCardStack);

      return !state.isMobile ? `${columns * cardWidth}px` : count > 0 ? `${cardWidth}px` : 'auto';
    },
    gameStatus() {
      return this.game?.status || this.getSuperGame()?.status;
    },
    cardEventCustomStyle() {
      const serverOrigin = this.state?.serverOrigin;
      const game = this.game;
      if (!serverOrigin || !game?.templates?.card) return {};
      return {
        backgroundImage: `url(${serverOrigin}/img/cards/${game.templates.card}/back-side.jpg)`,
      };
    },
    handCardsListWidthPx() {
      if (this.handCardsWidth === 'auto') return 0;
      return parseInt(this.handCardsWidth, 10) || 0;
    },
    showIamCardToggle() {
      if (state.isMobile) return;
      if (!this.iam || this.gameStatus === 'WAIT_FOR_PLAYERS') return false;
      return this.handCardsListWidthPx > window.innerWidth * 0.15;
    },
  },
  methods: {
    toggleShowCards() {
      if (!this.iam) return;
      this.showCards = !this.showCards;
    },
    /**
     * Смещение карты/костяшки внутри руки (drag по столу).
     * Хранится в player.handOffsets и бродкастится — соперники видят то же положение.
     * Только для 3D-режима: в 2D рука работает ровно так, как работала до 3D.
     */
    handOffsetStyle(id) {
      if (this.state?.viewMode !== '3d') return undefined;
      const offset = id && this.player?.handOffsets?.[id];
      if (!offset || (!offset.left && !offset.top)) return undefined;
      // Отдельное CSS-свойство translate не ломает transform (scale/rotate) элемента
      return { translate: `${offset.left}px ${offset.top}px` };
    },
    /** Перетаскивание карты в руке (только 3D): позиция уезжает в store и видна соперникам. */
    onHandCardPointerDown(e) {
      if (this.state?.viewMode !== '3d') return;
      if (!this.iam || this.gameState.viewerMode || e.button !== 0) return;
      const node = e.target?.closest?.('.card-event');
      if (!node || !node.closest('.hand-cards-list')) return;
      const cardId = node.getAttribute('data-card-id');
      if (!cardId) return;

      // Карта лежит над 3D-доской: не отдаём pointerdown камере, иначе поле
      // начнёт вращаться вместе с перетаскиванием
      e.stopPropagation();

      const pressedOnInfo = !!e.target?.closest?.('.card-info-btn');
      const startX = e.clientX;
      const startY = e.clientY;
      const base = this.readTranslate(node);
      let moved = false;

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < 5) return;
        moved = true;
        node.style.translate = `${Math.round(base.x + dx)}px ${Math.round(base.y + dy)}px`;
      };
      const onUp = (ev) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (!moved) {
          // Кнопка «i» скрыта до наведения: если нажали в её область, пока она
          // была невидима, нативный click ушёл бы в саму карту (выбор). Открываем
          // информацию сами и гасим click по карте.
          if (!pressedOnInfo) {
            const infoBtn = node.querySelector('.card-info-btn');
            if (infoBtn && this.isPointInElement(infoBtn, ev.clientX, ev.clientY)) {
              this.suppressNextClick('.card-info-btn');
              infoBtn.click();
            }
          }
          return;
        }
        // Погасить клик по карте, иначе сработает toggleSelect
        const stop = (ev2) => {
          ev2.stopPropagation();
          ev2.preventDefault();
        };
        window.addEventListener('click', stop, true);
        setTimeout(() => window.removeEventListener('click', stop, true), 120);
        const offset = this.readTranslate(node);
        this.handleGameApi?.({
          name: 'moveHandItem',
          data: { itemId: cardId, left: Math.round(offset.x), top: Math.round(offset.y) },
        })?.catch?.(() => {});
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    isPointInElement(el, x, y) {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    },
    suppressNextClick(allowSelector) {
      const stop = (ev) => {
        if (allowSelector && ev.target?.closest?.(allowSelector)) return;
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener('click', stop, true);
      setTimeout(() => window.removeEventListener('click', stop, true), 150);
    },
    readTranslate(node) {
      const value = window.getComputedStyle(node).translate;
      if (!value || value === 'none') return { x: 0, y: 0 };
      const parts = value.split(' ').map((v) => parseFloat(v) || 0);
      return { x: parts[0] || 0, y: parts[1] || 0 };
    },
  },
};
</script>

<style lang="scss">
#game {
  $card-width: 130px;
  $max-card-stack: 4;
  $plane-height: 250px;
  $plane-width: 500px;

  &.debug {
    .player.iam {
      .hand-planes {
        max-width: 1000px;
      }
    }
  }

  .player.iam .iam-card-toggle {
    width: 60px;
    height: 90px;
    color: white;
    font-size: 36px;
    display: flex;
    justify-content: center;
    align-items: center;
    background-size: cover;
    background-repeat: no-repeat;
    background-position: center;
    cursor: pointer;
    border-radius: 10px;
    margin-right: 5px;
    flex-shrink: 0;

    > div {
      z-index: 1;
    }

    &:hover {
      opacity: 0.7;
    }
  }

  &.mobile-view {
    .player.iam {
      > .inner-content {
        > .player-hands {
          flex-wrap: nowrap;

          .plane.add-block-action {
            z-index: 5;
          }
        }
      }
    }

    .hand-cards-list {
      overflow-y: auto;
      overflow-x: hidden;
      max-height: 400px;

      .hand-cards {
        margin-top: 130px;
      }
    }

    &.portrait-view {
      .player {
        &:not(.iam) {
          > .inner-content {
            flex-direction: row;

            .hand-planes {
              flex-wrap: wrap;
              flex-direction: column-reverse;
              align-items: flex-end;

              .plane.in-hand {
                transform: scale(0.4);
                transform-origin: top right;
                margin: 0px 0px 150px -450px;
                order: 0;

                @for $i from 1 through 10 {
                  &:nth-child(#{$i}) {
                    margin-bottom: calc(-20px + (30px * ($i - 1))) !important;

                    &:hover {
                      margin-bottom: calc(20px + (30px * ($i - 1))) !important;
                    }

                    &.card-plane {
                      order: -1;
                      z-index: 2;
                      margin: 280px -150px 260px -220px !important;
                    }
                  }
                }
              }
            }
          }
        }

        &.iam {
          .hand-planes {
            align-items: flex-end;
            justify-content: flex-start;
            margin-bottom: 200px;
            margin-right: 40px;
            display: flex;
            flex-direction: column-reverse;
            height: auto;
            flex-wrap: nowrap;

            .plane.in-hand:not(.card-plane) {
              transform: scale(0.4);
              transform-origin: top right;
              margin: 25px 0px -200px 0px;
            }

            .plane.in-hand.card-plane {
              margin: 0px 130px -210px 0px;

              &:hover {
                margin-bottom: -210px !important;
              }
            }

            .plane.add-block-action {
              left: auto;
              bottom: 140px;
            }
          }
        }
      }

      .player-hands {
        justify-content: flex-start;
        height: initial;
      }

      .hand-dices {
        .card-event {
          display: none;
        }
      }
    }

    &.landscape-view {
      .hand-cards-list {
        @media only screen and (max-height: 360px) {
          max-height: 300px;
        }
      }
    }
  }

  &:not(.mobile-view) {
    .hand-cards-list {
      .hand-cards {
        margin-left: 10px;
        gap: 10px;
        max-height: 250px;
        flex-direction: column;
      }
    }
  }

  &.viewer-mode {
    .hand-dices-list {
      > .hand-dices-list-content {
        z-index: 1;
        transform: scale(0.7);
        transform-origin: bottom left;
      }
    }

    .player {
      &:not(.iam) {
        .hand-cards-list {
          width: 130px !important;
          .hand-cards {
            scale: 1;
          }
        }
      }
    }
  }
}

.player {
  &:not(.iam) {
    position: relative;
    margin-top: 10px;

    > .inner-content {
      display: flex;
      align-items: flex-end;
      flex-direction: row-reverse;

      .player-hands {
        justify-content: flex-start !important;

        .hand-planes {
          height: 0px;
          margin-left: 200px;
        }
      }

      .hand-cards-list {
        order: -1;

        .hand-cards {
          scale: 0.5;
          transform-origin: left bottom;
        }
      }
    }

    .plane.in-hand {
      z-index: 1;
      flex-shrink: 0;

      &:not(.card-plane) {
        box-shadow: inset 0px 0px 20px 10px black;
        margin: 0px 0px 150px -450px;
        order: -1;

        &:hover {
          margin-bottom: 190px !important;
          cursor: pointer;
          z-index: 4;
        }
      }

      &.fake > .custom-bg {
        display: none;
      }

      @for $i from 1 through 10 {
        &:nth-child(#{$i}) {
          margin-bottom: calc(150px + (30px * ($i - 1))) !important;

          &:hover {
            margin-bottom: calc(190px + (30px * ($i - 1))) !important;
          }

          &.card-plane {
            order: 0;
            z-index: 2;
            margin: 180px 0px 260px -160px !important;
          }
        }
      }

      &.card-plane {
        order: 0;
        z-index: 2;
        margin: 180px 0px 260px -160px;

        > .price {
          display: none;
        }

        &:hover {
          margin-bottom: 300px !important;
        }
      }
    }
  }

  &.iam {
    > .inner-content {
      display: flex;
      align-items: flex-end;
      position: absolute;
      right: 0px;
      bottom: 0px;
      height: 0px;
    }

    .card-worker {
      .user-name {
        display: none !important;
      }
    }

    .plane {
      &.in-hand {
        z-index: 1;
        background-size: contain;

        &:not(.card-plane) {
          order: 0;
          margin: 125px -180px 300px -400px;

          &:hover {
            z-index: 4 !important;
            opacity: 1;
            margin-bottom: 340px;
            cursor: pointer;
          }
        }

        &.card-plane {
          order: -1;
          z-index: 2;
          margin: 180px 0px 260px -160px;

          > .price {
            font-size: 24px;
          }

          &:hover {
            margin-bottom: 300px !important;
            cursor: pointer;
          }
        }

        &.add-block-action {
          background-size: cover;
          transform-origin: center;
          flex-shrink: 0;
          position: absolute;
          z-index: 0;
          width: 200px;
          height: 100px;
          bottom: 70px;
          left: -220px;
          border-radius: 10px;
          margin: 0px !important;

          &::after {
            display: none;
          }

          > .custom-bg {
            display: none;
          }

          &::before {
            content: '+';
            background: rgb(0 255 0 / 40%);
            display: block;
            z-index: 1;
            font-size: 100px;
            color: white;
            text-align: left;
            padding-left: 20px;
            width: 180px;
            height: 100%;
            line-height: 100px;
            border-radius: 10px;
          }

          &:hover {
            // right: -50px;
            left: -280px;
            width: 500px;
            height: 250px;
            bottom: -36px;

            &::after {
              display: block;
            }

            > .custom-bg {
              display: flex;
            }

            &::before {
              content: '+';
              padding-left: 8px;
              width: 100%;
            }
          }

          > .price {
            display: none !important;
          }
        }

        &:hover > .price {
          display: block;
        }
      }
    }

    .hand-planes {
      height: 0px;
      width: 100%;
      justify-content: flex-end;

      &::before {
        // content: '';
        width: 100%;
        position: absolute;
        bottom: 0px;
        height: 70px;
        background: #00000099;
        z-index: 2;
      }
    }
  }

  .plane {
    .domino-dice {
      opacity: 0.5;
      cursor: pointer !important;

      > .controls {
        display: none !important;
      }
    }

    &.in-hand {
      transform: scale(0.5);
      transform-origin: center right;
    }
  }
}

.player-hands {
  display: flex;
  flex-wrap: nowrap;
  align-items: flex-end;
  padding: 0px 10px;
  flex-direction: row;
  position: relative;
  height: 0px;
  width: 100%;

  .hand-cards-list {
    &.tutorial-active {
      box-shadow: 0 0 10px 10px #f4e205 !important;
    }
  }

  > .ps {
    > .ps__rail-y {
      display: none !important;
    }
  }
}

.player.not-ready {
  .card-worker,
  .player-hands {
    opacity: 0.5;
  }
}

.hand-cards {
  display: flex;
  flex-wrap: wrap;

  > .card-event {
    margin-top: -130px;
  }
}

.hand-dices-list {
  display: flex;
  flex-wrap: wrap;
  flex-direction: column;
  height: auto;
  width: auto;

  > .hand-dices-list-content {
    width: 0px;
    height: 150px;
    position: relative;
  }
}

.hand-dices {
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  justify-content: flex-end;
  align-items: flex-end;
  padding: 0px;

  position: absolute;
  left: 0px;
  bottom: 0px;
  height: 0px;
  width: auto;
  transform-origin: left bottom;

  .domino-dice {
    height: 140px;
    width: 70px;
  }

  .card-event {
    scale: 0.7;
    transform-origin: bottom;
  }
}

.player.iam,
#game.mobile-view.portrait-view {
  .hand-dices {
    right: 0px;
    transform-origin: right bottom;
  }
}

.hand-planes {
  display: flex;
  justify-content: center;
  align-items: center;
  // margin-right: 540px;

  &::after {
    // content: '';
    width: 540px;
    flex-shrink: 0;
  }

  > .plane {
    flex-shrink: 2;
    position: relative;

    &.card-plane {
      flex-shrink: 0;

      .port-wraper {
        display: none;
      }
    }

    > .price {
      display: none;
    }
  }

  > .ps__rail-x {
    left: auto !important;
    right: 0px;
  }
}

.workers {
  z-index: 3;
}

.deck-counters {
  position: absolute;
  color: white;
  font-size: 24px;
  width: 100%;
  right: 0px;
  bottom: 0px;
  text-align: right;

  b {
    font-size: 42px;
  }
}

.player-code {
  display: none;
  color: yellow;
  margin-top: -32px;
  position: absolute;
  text-align: left;
}
.player.iam {
  .player-code {
    right: 0px;
    text-align: right;
  }
}
#game.debug {
  .player-code {
    display: block;
  }
}
</style>
