/** Online co-op menu (create / join room) and lobby view. */
import { CLASS_LIST, CLASSES } from '@shared/data/classes';
import type { HeroId } from '@shared/data/types';
import { MAX_ROOM_PLAYERS, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@shared/protocol';
import type { RoomPaceMode } from '@shared/sim/types';
import { setNickname, setServerUrlOverride } from '../../engine/storage';
import {
  isRu,
  t,
  trHeroName,
  trHeroTitle,
} from '../../i18n';
import { resolveDefaultWsUrl } from '../../netClient';
import type { UIManager } from '../uiManager';
import { escapeHtml } from '../uiHelpers';
import { renderMainMenu, bindMenuPreviews, bindBackToTitle } from './menuViews';

export function renderCoopMenuView(ui: UIManager): void {
  const ru = isRu();
  const isConnecting = ui.coopConnectionState === 'connecting';
  const defaultUrl = resolveDefaultWsUrl();

  const heroPillsHtml = CLASS_LIST.map((cls) => {
    const selected = ui.coopHeroId === cls.id;
    return `
      <button
        type="button"
        class="coop-hero-pill ${selected ? 'selected' : ''}"
        data-coop-pick-hero="${cls.id}"
        style="--hero-accent:${cls.accentColor}"
      >
        <canvas class="coop-hero-pill-canvas pixel-art" width="32" height="32" data-hero-preview="${cls.id}"></canvas>
        <span>${escapeHtml(trHeroName(cls.id, cls.name))}</span>
      </button>
    `;
  }).join('');

  ui.menuLayer.innerHTML = `
    <div class="modal-card subview-compact-card">
      <div class="menu-header">
        <div class="subview-title-row">
          <button type="button" class="px-btn" data-menu-back>← ${t('common.back', 'BACK')}</button>
          <div class="menu-title-block">
            <h1 class="menu-title">${t('coop.title', 'ONLINE CO-OP')}</h1>
            <p class="menu-subtitle">${
              ru
                ? 'Играйте в команде до 4 друзей — улучшения на лету, общие боссы и воскрешения'
                : 'Team up with up to 4 friends — live personal upgrades, shared bosses & revives'
            }</p>
          </div>
        </div>
      </div>

      ${
        ui.coopErrorText
          ? `<div class="coop-error-banner" role="alert">${escapeHtml(ui.coopErrorText)}</div>`
          : ''
      }

      <div class="coop-form-card">
        <div class="coop-field-row">
          <label class="coop-field-label" for="coop-nickname-input">${ru ? 'НИКНЕЙМ ИГРОКА' : 'PLAYER NICKNAME'}</label>
          <input
            id="coop-nickname-input"
            type="text"
            class="px-input"
            maxlength="20"
            placeholder="${ru ? 'напр. МотиМаг' : 'e.g. MochiMage'}"
            value="${escapeHtml(ui.coopNickname)}"
            autocomplete="nickname"
            data-coop-nickname
          />
        </div>

        <div class="coop-field-row">
          <span class="coop-field-label">${ru ? 'СТАРТОВЫЙ ГЕРОЙ (МОЖНО СМЕНИТЬ В ЛОББИ)' : 'STARTING HERO (CAN CHANGE IN LOBBY)'}</span>
          <div class="coop-hero-strip">
            ${heroPillsHtml}
          </div>
        </div>
      </div>

      <div class="coop-actions-grid">
        <div class="coop-action-box">
          <h3 class="coop-action-title">${ru ? 'СОЗДАТЬ КОМНАТУ' : 'HOST A NEW ROOM'}</h3>
          <p class="coop-action-desc">${
            ru
              ? 'Сгенерируйте 4-буквенный код комнаты и выберите темп игры в лобби.'
              : 'Generate a 4-character Room Code and pick pace mode in the lobby.'
          }</p>
          <button
            type="button"
            class="px-btn px-btn-primary coop-big-btn"
            data-coop-create
            ${isConnecting ? 'disabled' : ''}
          >
            ${isConnecting ? (ru ? 'ПОДКЛЮЧЕНИЕ...' : 'CONNECTING...') : ru ? 'СОЗДАТЬ КОМНАТУ' : 'CREATE ROOM'}
          </button>
        </div>

        <div class="coop-action-box">
          <h3 class="coop-action-title">${ru ? 'ВОЙТИ ПО КОДУ' : 'JOIN BY ROOM CODE'}</h3>
          <p class="coop-action-desc">${
            ru ? 'Введите 4-буквенный код комнаты хоста, чтобы присоединиться.' : "Enter your host's 4-letter Room Code to join their squad."
          }</p>
          <div class="coop-join-row">
            <input
              type="text"
              class="px-input coop-code-input"
              maxlength="${ROOM_CODE_LENGTH}"
              placeholder="ABCD"
              value="${escapeHtml(ui.coopJoinCode)}"
              spellcheck="false"
              autocapitalize="characters"
              data-coop-code-input
            />
            <button
              type="button"
              class="px-btn px-btn-lavender coop-big-btn"
              data-coop-join
              ${isConnecting ? 'disabled' : ''}
            >
              ${isConnecting ? '...' : ru ? 'ВОЙТИ' : 'JOIN ROOM'}
            </button>
          </div>
        </div>
      </div>

      <details class="coop-server-details" ${ui.coopServerPanelOpen ? 'open' : ''} data-coop-server-details>
        <summary class="coop-server-summary">
          <span>${ru ? 'Свой URL сервера (необязательно)' : 'Server URL Override (Optional / Mobile Testing)'}</span>
          <span class="px-pill">${ui.coopServerOverride ? (ru ? 'СВОЙ' : 'CUSTOM') : ru ? 'ПО УМОЛЧАНИЮ' : 'DEFAULT'}</span>
        </summary>
        <div class="coop-server-body">
          <div class="coop-server-default-hint">${ru ? 'По умолчанию:' : 'Default:'} <code>${escapeHtml(defaultUrl)}</code></div>
          <div class="coop-server-input-row">
            <input
              type="url"
              class="px-input"
              placeholder="${escapeHtml(defaultUrl)}"
              value="${escapeHtml(ui.coopServerOverride)}"
              spellcheck="false"
              data-coop-server-input
            />
            <button type="button" class="px-btn" data-coop-server-reset>${ru ? 'СБРОС' : 'RESET'}</button>
          </div>
        </div>
      </details>
    </div>
  `;

  bindMenuPreviews(ui);
  bindBackToTitle(ui);

  const nickInput = ui.menuLayer.querySelector<HTMLInputElement>('[data-coop-nickname]');
  nickInput?.addEventListener('input', () => {
    ui.coopNickname = nickInput.value.slice(0, 20);
    setNickname(ui.coopNickname);
  });

  const heroBtns = ui.menuLayer.querySelectorAll<HTMLButtonElement>('[data-coop-pick-hero]');
  heroBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.game.audio.unlock();
      ui.game.audio.playClick();
      ui.coopHeroId = btn.dataset.coopPickHero as HeroId;
      heroBtns.forEach((b) =>
        b.classList.toggle('selected', b.dataset.coopPickHero === ui.coopHeroId)
      );
    });
  });

  const codeInput = ui.menuLayer.querySelector<HTMLInputElement>('[data-coop-code-input]');
  codeInput?.addEventListener('input', () => {
    const cleaned = codeInput.value
      .toUpperCase()
      .split('')
      .filter((ch) => ROOM_CODE_ALPHABET.includes(ch))
      .join('')
      .slice(0, ROOM_CODE_LENGTH);
    codeInput.value = cleaned;
    ui.coopJoinCode = cleaned;
  });
  codeInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && ui.coopJoinCode.length === ROOM_CODE_LENGTH) {
      triggerJoinRoom(ui);
    }
  });

  const detailsEl = ui.menuLayer.querySelector<HTMLDetailsElement>('[data-coop-server-details]');
  detailsEl?.addEventListener('toggle', () => {
    ui.coopServerPanelOpen = detailsEl.open;
  });

  const serverInput = ui.menuLayer.querySelector<HTMLInputElement>('[data-coop-server-input]');
  serverInput?.addEventListener('input', () => {
    ui.coopServerOverride = serverInput.value.trim();
    setServerUrlOverride(ui.coopServerOverride);
  });

  ui.menuLayer.querySelector('[data-coop-server-reset]')?.addEventListener('click', () => {
    ui.game.audio.playClick();
    ui.coopServerOverride = '';
    setServerUrlOverride('');
    if (serverInput) serverInput.value = '';
    renderMainMenu(ui);
  });

  ui.menuLayer.querySelector('[data-coop-create]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    ui.coopErrorText = '';
    setNickname(ui.coopNickname);
    ui.game.createCoopRoom({
      heroId: ui.coopHeroId,
      paceMode: 'coop_pace',
      name: ui.coopNickname || undefined,
      serverUrl: ui.coopServerOverride || undefined,
    });
  });

  ui.menuLayer.querySelector('[data-coop-join]')?.addEventListener('click', () => {
    triggerJoinRoom(ui);
  });
}

export function triggerJoinRoom(ui: UIManager): void {
  ui.game.audio.unlock();
  ui.game.audio.playClick();
  ui.coopErrorText = '';
  setNickname(ui.coopNickname);
  ui.game.joinCoopRoom({
    roomCode: ui.coopJoinCode,
    heroId: ui.coopHeroId,
    name: ui.coopNickname || undefined,
    serverUrl: ui.coopServerOverride || undefined,
  });
}

export function renderCoopLobbyView(ui: UIManager): void {
  const ru = isRu();
  const room = ui.coopRoomState ?? ui.game.getCoopRoomState();
  if (!room) {
    ui.menuView = 'coop_menu';
    renderCoopMenuView(ui);
    return;
  }

  const myPlayerId = ui.game.net.getPlayerId();
  const isHost = ui.game.net.getIsHost();
  const myEntry = room.players.find((p) => p.playerId === myPlayerId);
  const myHeroId: HeroId = myEntry?.heroId ?? ui.coopHeroId;
  const myReady = myEntry?.ready ?? false;

  const allOthersReady = room.players.every((p) => p.isHost || p.ready);
  const isSoloTestStart = room.players.length === 1;
  const canStartMatch = isHost && (isSoloTestStart || allOthersReady);

  const slotsHtml: string[] = [];
  for (let slotNum = 1; slotNum <= MAX_ROOM_PLAYERS; slotNum++) {
    const player = room.players.find((p) => p.slotId === slotNum);
    if (player) {
      const cls = CLASSES[player.heroId];
      const heroName = trHeroName(cls.id, cls.name);
      const heroTitle = trHeroTitle(cls.id, cls.title);
      const isMe = player.playerId === myPlayerId;
      const readyBadge = player.ready
        ? `<span class="lobby-ready-badge ready">${ru ? '✓ ГОТОВ' : '✓ READY'}</span>`
        : player.isHost && isSoloTestStart
        ? `<span class="lobby-ready-badge host-solo">${ru ? 'ГОТОВ К ТЕСТУ' : 'READY TO TEST'}</span>`
        : `<span class="lobby-ready-badge waiting">${ru ? 'НЕ ГОТОВ' : 'NOT READY'}</span>`;

      slotsHtml.push(`
        <div class="lobby-slot filled ${isMe ? 'is-me' : ''} ${player.ready ? 'is-ready' : ''}">
          <div class="lobby-slot-avatar" style="background:${cls.accentColor}">
            <canvas class="lobby-slot-canvas pixel-art" width="32" height="32" data-hero-preview="${player.heroId}"></canvas>
          </div>
          <div class="lobby-slot-info">
            <div class="lobby-slot-name-row">
              <span class="lobby-slot-name">${escapeHtml(player.name)}</span>
              ${isMe ? `<span class="px-pill lobby-you-pill">${ru ? 'ВЫ' : 'YOU'}</span>` : ''}
              ${player.isHost ? `<span class="px-pill lobby-host-pill">${ru ? '★ ХОСТ' : '★ HOST'}</span>` : ''}
            </div>
            <div class="lobby-slot-class">${escapeHtml(heroName)} — ${escapeHtml(heroTitle)}</div>
            <div class="lobby-slot-status-row">
              ${readyBadge}
              ${!player.connected ? '<span class="px-pill" style="background:var(--coral)">DC</span>' : ''}
            </div>
          </div>
        </div>
      `);
    } else {
      slotsHtml.push(`
        <div class="lobby-slot empty">
          <div class="lobby-slot-empty-num">P${slotNum}</div>
          <div class="lobby-slot-empty-text">${ru ? 'ОЖИДАНИЕ ИГРОКА...' : 'WAITING FOR PLAYER...'}</div>
        </div>
      `);
    }
  }

  const classPickerHtml = CLASS_LIST.map((cls) => {
    const selected = myHeroId === cls.id;
    return `
      <button
        type="button"
        class="coop-hero-pill ${selected ? 'selected' : ''}"
        data-lobby-class="${cls.id}"
        style="--hero-accent:${cls.accentColor}"
      >
        <canvas class="coop-hero-pill-canvas pixel-art" width="32" height="32" data-hero-preview="${cls.id}"></canvas>
        <span>${escapeHtml(trHeroName(cls.id, cls.name))}</span>
      </button>
    `;
  }).join('');

  const paceHtml = isHost
    ? `
      <div class="lobby-pace-toggle">
        <button
          type="button"
          class="px-btn ${room.paceMode === 'coop_pace' ? 'px-btn-primary' : ''}"
          data-lobby-pace="coop_pace"
        >
          ${ru ? 'КООП 20М' : 'CO-OP 20M'}
        </button>
        <button
          type="button"
          class="px-btn ${room.paceMode === 'standard' ? 'px-btn-blue' : ''}"
          data-lobby-pace="standard"
        >
          ${ru ? 'СТАНДАРТ 30М' : 'STANDARD 30M'}
        </button>
      </div>
    `
    : `
      <span class="px-pill" style="background:${room.paceMode === 'coop_pace' ? 'var(--mint)' : 'var(--baby-blue)'}">
        ${ru ? 'ТЕМП:' : 'PACE:'} ${room.paceMode === 'coop_pace' ? (ru ? 'КООП 20М' : 'CO-OP 20M') : ru ? 'СТАНДАРТ 30М' : 'STANDARD 30M'}
      </span>
    `;

  ui.menuLayer.innerHTML = `
    <div class="modal-card subview-compact-card">
      <div class="menu-header">
        <div class="subview-title-row">
          <button type="button" class="px-btn px-btn-coral" data-lobby-leave>← ${ru ? 'ВЫЙТИ' : 'LEAVE'}</button>
          <div class="menu-title-block">
            <h1 class="menu-title">${ru ? 'ЛОББИ КООПА' : 'CO-OP LOBBY'}</h1>
            <p class="menu-subtitle">${room.players.length}/${MAX_ROOM_PLAYERS} ${ru ? 'игроков в комнате' : 'Players Joined'}</p>
          </div>
        </div>

        <div class="lobby-code-card">
          <span class="lobby-code-label">${ru ? 'КОД КОМНАТЫ' : 'ROOM CODE'}</span>
          <span class="lobby-code-value">${escapeHtml(room.roomCode)}</span>
          <button type="button" class="px-btn px-btn-butter lobby-copy-btn" data-lobby-copy>
            ${ui.coopCodeCopied ? (ru ? '✓ СКОПИРОВАНО!' : '✓ COPIED!') : ru ? 'КОПИРОВАТЬ' : 'COPY CODE'}
          </button>
        </div>
      </div>

      ${
        ui.coopErrorText
          ? `<div class="coop-error-banner" role="alert">${escapeHtml(ui.coopErrorText)}</div>`
          : ''
      }

      <div class="lobby-slots-grid">
        ${slotsHtml.join('')}
      </div>

      <div class="lobby-controls-bar">
        <div class="lobby-control-group">
          <span class="coop-field-label">${ru ? 'ВАШ ГЕРОЙ' : 'YOUR HERO'}</span>
          <div class="coop-hero-strip">
            ${classPickerHtml}
          </div>
        </div>

        <div class="lobby-control-group">
          <span class="coop-field-label">${ru ? 'ТЕМП МАТЧА' : 'MATCH PACE'}</span>
          ${paceHtml}
        </div>
      </div>

      <div class="lobby-footer">
        <button
          type="button"
          class="px-btn ${myReady ? 'px-btn-primary' : 'px-btn-butter'} lobby-action-btn"
          data-lobby-ready
        >
          ${myReady ? (ru ? '✓ ГОТОВ (НАЖМИТЕ ДЛЯ ОТМЕНЫ)' : '✓ READY (TAP TO UNREADY)') : ru ? 'ГОТОВ' : 'READY UP'}
        </button>

        ${
          isHost
            ? `
          <button
            type="button"
            class="px-btn px-btn-lavender lobby-action-btn lobby-start-btn"
            data-lobby-start
            ${canStartMatch ? '' : 'disabled'}
          >
            ${isSoloTestStart ? (ru ? 'НАЧАТЬ СОЛО-ТЕСТ КООПА' : 'START SOLO CO-OP TEST') : ru ? 'НАЧАТЬ МАТЧ' : 'START MATCH'}
          </button>
        `
            : `<div class="lobby-wait-note">${ru ? 'Ожидание, пока хост начнёт матч...' : 'Waiting for Host to start the match...'}</div>`
        }
      </div>
      ${
        isHost && !canStartMatch
          ? `<div class="lobby-hint-line">${ru ? 'Все союзники должны нажать «Готов» перед началом.' : 'All joined teammates must click Ready before starting.'}</div>`
          : isHost && isSoloTestStart
          ? `<div class="lobby-hint-line">${ru ? `Поделитесь кодом <strong>${escapeHtml(room.roomCode)}</strong> (до 4 игроков) или начните сейчас для 1-игрового теста.` : `Share code <strong>${escapeHtml(room.roomCode)}</strong> for up to 4 players, or start now for 1-player online testing.`}</div>`
          : ''
      }
    </div>
  `;

  bindMenuPreviews(ui);

  ui.menuLayer.querySelector('[data-lobby-leave]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    ui.coopRoomState = null;
    ui.coopErrorText = '';
    ui.game.leaveCoopRoom();
    ui.menuView = 'coop_menu';
    renderMainMenu(ui);
  });

  ui.menuLayer.querySelector('[data-lobby-copy]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    const code = room.roomCode;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(code).catch(() => {});
    } else {
      const temp = document.createElement('textarea');
      temp.value = code;
      temp.style.position = 'fixed';
      temp.style.opacity = '0';
      document.body.appendChild(temp);
      temp.select();
      try {
        document.execCommand('copy');
      } catch {
        // Ignore fallback errors
      }
      document.body.removeChild(temp);
    }
    ui.coopCodeCopied = true;
    if (ui.coopCopyFeedbackTimer) clearTimeout(ui.coopCopyFeedbackTimer);
    ui.coopCopyFeedbackTimer = setTimeout(() => {
      ui.coopCodeCopied = false;
      if (ui.menuView === 'coop_lobby' && ui.game.getState() === 'menu') {
        renderMainMenu(ui);
      }
    }, 1800);
    renderMainMenu(ui);
  });

  const classBtns = ui.menuLayer.querySelectorAll<HTMLButtonElement>('[data-lobby-class]');
  classBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const heroId = btn.dataset.lobbyClass as HeroId;
      ui.coopHeroId = heroId;
      ui.game.audio.unlock();
      ui.game.audio.playClick();
      ui.game.net.selectClass(heroId);
    });
  });

  const paceBtns = ui.menuLayer.querySelectorAll<HTMLButtonElement>('[data-lobby-pace]');
  paceBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const pace = btn.dataset.lobbyPace as RoomPaceMode;
      ui.game.audio.unlock();
      ui.game.audio.playClick();
      ui.game.net.setPaceMode(pace);
    });
  });

  ui.menuLayer.querySelector('[data-lobby-ready]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    ui.game.net.toggleReady();
  });

  ui.menuLayer.querySelector('[data-lobby-start]')?.addEventListener('click', () => {
    if (!canStartMatch) return;
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    ui.coopErrorText = '';
    ui.game.net.startMatch();
  });
}
