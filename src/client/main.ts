// Global styles, split by area. Order matters: later files override earlier ones.
import './styles/01-base.css';
import './styles/02-hud.css';
import './styles/03-menu.css';
import './styles/04-modals.css';
import './styles/05-responsive.css';
import './styles/06-screens.css';
import './styles/07-coop.css';
import './styles/08-polish.css';
import { GameEngine } from './engine/game';
import { getLanguagePreference } from './engine/storage';
import { setLanguage } from './i18n';
import { UIManager } from './ui/uiManager';

function bootstrap(): void {
  setLanguage(getLanguagePreference());
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root');
  if (!canvas || !uiRoot) return;

  let ui: UIManager | null = null;

  const game = new GameEngine(canvas, {
    onStateChange: (state) => ui?.handleStateChange(state),
    onAimModeChange: (mode) => ui?.handleAimModeChange(mode),
    onLevelUp: (choices) => ui?.handleLevelUp(choices),
    onBossChestCollected: (choices) => ui?.handleBossChestCollected(choices),
    onGameOver: (summary) => ui?.handleGameOver(summary),
    onCoopConnectionChange: (conn) => ui?.handleCoopConnectionChange(conn),
    onCoopRoomState: (roomState) => ui?.handleCoopRoomState(roomState),
    onCoopUpgradeChoices: (upgrade) => ui?.handleCoopUpgradeChoices(upgrade),
    onCoopPauseToggle: (open) => ui?.handleCoopPauseToggle(open),
    onCoopMatchEnd: (summary) => ui?.handleCoopMatchEnd(summary),
    onCoopError: (code, message) => ui?.handleCoopError(code, message),
    onCoopReconnectFailed: (reason) => ui?.handleCoopReconnectFailed(reason),
  });

  ui = new UIManager(uiRoot, game);
  game.start();
}

bootstrap();
