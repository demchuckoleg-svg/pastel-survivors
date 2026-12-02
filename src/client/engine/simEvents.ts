/** Solo: turns simulation events into sounds, particles, numbers and UI callbacks. */
import { formatBig } from '@shared/bigNumber';
import { PALETTE } from '@shared/data/palette';
import { getEvolutionBranchDef } from '@shared/data/synergies';
import type { SimEvent } from '@shared/sim/events';
import { DEFAULT_LOCAL_PLAYER_ID } from '@shared/sim/simulation';
import type { RunStatsSnapshot } from '@shared/sim/types';
import {
  isRu,
  trBossName,
  trBossTitle,
  trBranchName,
  trFloatingText,
  trSynergyName,
} from '../i18n';
import { recordRunResult } from './storage';
import type { GameEngine } from './game';
import { damageNumberColor } from './gameConstants';
import { spawnHitBurst, spawnDeathPuff, spawnGroundDecal } from './effects';

export function processSimEvents(g: GameEngine, events: readonly SimEvent[]): void {
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    switch (ev.type) {
      case 'AbilityFired': {
        g.triggerHeroAttack(ev.playerId);
        break;
      }

      case 'DamageDealt': {
        if (ev.playerId === DEFAULT_LOCAL_PLAYER_ID) {
          g.telemetry.recordDamage(ev.sourceId, ev.amount, ev.isCrit);
        }
        const critTier = ev.critTier ?? (ev.isCrit ? 1 : 0);
        g.spawnFloatingText(
          ev.x + (Math.random() - 0.5) * 14,
          ev.y - ev.radius - 4,
          ev.shattered
            ? `${formatBig(ev.amount)}!`
            : critTier >= 3
            ? `${formatBig(ev.amount)}!!`
            : formatBig(ev.amount),
          damageNumberColor(ev.isCrit, critTier, ev.shattered),
          ev.isCrit || ev.shattered
        );
        spawnHitBurst(g, ev.x, ev.y, ev.color, ev.isCrit || ev.shattered, true, ev.sourceId);
        if (!ev.silent) {
          g.audio.playHit(ev.isCrit);
        }
        break;
      }

      case 'EnemyKilled': {
        if (ev.isBoss) {
          g.spawnRingParticle(ev.x, ev.y, ev.accentColor, 165, 0.55);
          g.spawnRingParticle(ev.x, ev.y, PALETTE.butter, 115, 0.45);
          spawnDeathPuff(g, ev.x, ev.y, ev.accentColor, 3);
          g.spawnParticles(ev.x, ev.y, ev.accentColor, 24, {
            speedMin: 60,
            speedMax: 250,
            sizeMin: 5,
            sizeMax: 9,
            shape: 'spark',
          });
          g.spawnParticles(ev.x, ev.y, PALETTE.butter, 14, {
            speedMin: 50,
            speedMax: 190,
            sizeMin: 4,
            sizeMax: 7,
            shape: 'debris',
          });
          spawnGroundDecal(g, ev.x, ev.y, 'frosting', ev.accentColor, 4.2, 6.5);
          g.spawnFloatingText(
            ev.x,
            ev.y - ev.radius - 16,
            isRu() ? 'БОСС ПОВЕРЖЕН!' : 'BOSS DEFEATED!',
            PALETTE.butter,
            true
          );
          g.addScreenShake(8.0, 0.4);
          g.audio.playPickup();
        } else {
          spawnDeathPuff(g, ev.x, ev.y, ev.accentColor, 1);
          g.spawnParticles(ev.x, ev.y, ev.accentColor, 8, {
            speedMin: 50,
            speedMax: 145,
            sizeMin: 4,
            sizeMax: 7,
            shape: 'debris',
          });
        }
        break;
      }

      case 'PlayerDamaged': {
        g.telemetry.recordDamageTaken(ev.amount);
        g.audio.playPlayerHit();
        g.addScreenShake(5.5, 0.18);
        g.spawnFloatingText(ev.x, ev.y - 24, `-${ev.amount}`, PALETTE.coral, true);
        g.spawnParticles(ev.x, ev.y, PALETTE.coral, 10, {
          speedMin: 55,
          speedMax: 150,
        });
        break;
      }

      case 'PlayerHealed': {
        g.spawnFloatingText(ev.x, ev.y - 24, `+${ev.amount}`, PALETTE.mint, false);
        g.spawnParticles(ev.x, ev.y, PALETTE.mintLight, 6, {
          speedMin: 30,
          speedMax: 85,
        });
        break;
      }

      case 'PickupCollected': {
        if (ev.xpTier) {
          g.audio.playXp(ev.xpTier);
          g.spawnParticles(ev.x, ev.y, PALETTE.mintLight, 4, {
            speedMin: 25,
            speedMax: 75,
            sizeMin: 2,
            sizeMax: 4,
          });
        } else if (ev.kind === 'heart') {
          g.audio.playPickup();
          g.spawnParticles(ev.x, ev.y, PALETTE.rose, 12, {
            speedMin: 40,
            speedMax: 130,
          });
        } else if (ev.kind === 'magnet') {
          g.audio.playPickup();
          g.spawnRingParticle(ev.x, ev.y, PALETTE.periwinkle, 160, 0.45);
          g.spawnFloatingText(ev.x, ev.y - 28, isRu() ? 'МАГНИТ!' : 'MAGNET!', PALETTE.periwinkle, true);
        }
        break;
      }

      case 'LevelUpTriggered': {
        g.audio.playLevelUp();
        g.spawnRingParticle(ev.x, ev.y, PALETTE.butter, 96, 0.42);
        g.spawnParticles(ev.x, ev.y, PALETTE.butter, 18, {
          speedMin: 70,
          speedMax: 190,
        });
        g.spawnFloatingText(
          ev.x,
          ev.y - 30,
          isRu() ? `УРОВЕНЬ ${ev.newLevel}!` : `LEVEL ${ev.newLevel}!`,
          PALETTE.butter,
          true
        );
        if (ev.choices.length > 0 && g.callbacks.onLevelUp) {
          g.syncStateCallback();
          g.callbacks.onLevelUp(ev.choices);
        }
        break;
      }

      case 'SynergyEvolved': {
        g.audio.playSynergy();
        g.spawnRingParticle(ev.x, ev.y, ev.color, 130, 0.5);
        g.spawnParticles(ev.x, ev.y, ev.color, 26, {
          speedMin: 80,
          speedMax: 240,
        });
        const synLabel = ev.branchId
          ? (() => {
              const br = getEvolutionBranchDef(ev.branchId);
              return trBranchName(br.synergyId, br.branch, br.name);
            })()
          : trSynergyName(ev.synergyId, ev.name);
        g.spawnFloatingText(ev.x, ev.y - 34, `${synLabel.toUpperCase()}!`, ev.color, true);
        break;
      }

      case 'ArtifactGranted': {
        if (ev.fullHeal) {
          g.spawnFloatingText(ev.x, ev.y - 26, isRu() ? 'ПОЛНОЕ ЛЕЧЕНИЕ!' : 'FULL HEAL!', PALETTE.mint, true);
        }
        g.audio.playSynergy();
        g.spawnRingParticle(ev.x, ev.y, ev.color, 110, 0.45);
        g.spawnParticles(ev.x, ev.y, ev.color, 22, {
          speedMin: 70,
          speedMax: 210,
        });
        break;
      }

      case 'BossSpawned': {
        g.audio.playBossAlert();
        g.addScreenShake(5.5, 0.32);
        g.spawnRingParticle(ev.x, ev.y, ev.boss.accentColor, 145, 0.55);
        g.spawnParticles(ev.x, ev.y, ev.boss.accentColor, 26, {
          speedMin: 75,
          speedMax: 220,
          sizeMin: 4,
          sizeMax: 8,
        });

        g.bossAlertTimer = 3.2;
        g.bossAlertTitle = trBossName(ev.boss.bossId, ev.boss.name).toUpperCase();
        g.bossAlertSubtitle = trBossTitle(ev.boss.bossId, ev.boss.title);
        g.bossAlertColor = ev.boss.accentColor;

        g.callbacks.onBossSpawned?.(ev.boss);
        break;
      }

      case 'BossDefeated': {
        g.callbacks.onBossDefeated?.(ev.boss);
        break;
      }

      case 'BossTelegraph':
      case 'ChestSpawned':
        break;

      case 'BossChestOpened': {
        g.spawnRingParticle(ev.x, ev.y, PALETTE.butter, 130, 0.5);
        g.spawnParticles(ev.x, ev.y, PALETTE.butter, 22, {
          speedMin: 60,
          speedMax: 200,
        });
        g.spawnFloatingText(ev.x, ev.y - 36, isRu() ? 'СУНДУК БОССА!' : 'BOSS CHEST!', PALETTE.butter, true);

        if (g.callbacks.onBossChestCollected) {
          g.audio.playSynergy();
          g.syncStateCallback();
          g.callbacks.onBossChestCollected(ev.choices);
        } else if (ev.choices.length > 0) {
          g.grantArtifact(ev.choices[0].id);
        }
        break;
      }

      case 'VfxBurst': {
        g.spawnParticles(ev.x, ev.y, ev.color, ev.count, ev.opts);
        break;
      }

      case 'VfxRing': {
        g.spawnRingParticle(ev.x, ev.y, ev.color, ev.maxRadius, ev.duration);
        if (g.graphicsQuality === 'high' && ev.maxRadius >= 65) {
          const isWarm =
            ev.color === PALETTE.coral ||
            ev.color === PALETTE.peach ||
            ev.color === PALETTE.butter;
          spawnGroundDecal(g, 
            ev.x,
            ev.y,
            isWarm ? 'scorch' : 'frosting',
            ev.color,
            Math.max(2, Math.min(4, ev.maxRadius / 38)),
            5.0
          );
          g.addScreenShake(2.8, 0.14);
        }
        break;
      }

      case 'VfxText': {
        g.spawnFloatingText(ev.x, ev.y, trFloatingText(ev.text), ev.color, ev.isCrit);
        break;
      }

      case 'ScreenShake': {
        g.addScreenShake(ev.intensity, ev.durationSec);
        break;
      }

      case 'PlayerDowned': {
        g.spawnRingParticle(ev.x, ev.y, PALETTE.lavenderLight, 72, 0.45);
        g.spawnFloatingText(ev.x, ev.y - 26, isRu() ? 'ПАЛ!' : 'DOWNED!', PALETTE.lavender, true);
        break;
      }

      case 'VampOrb': {
        g.visualVampOrbs.push({
          targetKey: ev.playerId,
          x: ev.fromX,
          y: ev.fromY,
          age: 0,
        });
        break;
      }

      case 'PlayerRevived': {
        g.audio.playLevelUp();
        g.spawnRingParticle(ev.x, ev.y, PALETTE.mintLight, 96, 0.5);
        g.spawnParticles(ev.x, ev.y, PALETTE.mint, 16, {
          speedMin: 60,
          speedMax: 160,
        });
        g.spawnFloatingText(ev.x, ev.y - 30, isRu() ? 'ВОСКРЕШЁН!' : 'REVIVED!', PALETTE.mint, true);
        break;
      }

      case 'EnemyTaunted':
      case 'UpgradeChoicesQueued':
      case 'UpgradePicked':
        break;

      case 'GameOverTriggered': {
        const { newBests } = recordRunResult(g.player.heroId, {
          timeSec: ev.snapshot.elapsedRunSec,
          level: ev.snapshot.level,
          kills: ev.snapshot.kills,
          bosses: ev.snapshot.bossesDefeated,
        });
        const summary: RunStatsSnapshot = {
          ...ev.snapshot,
          newBests,
        };
        g.syncStateCallback();
        g.callbacks.onGameOver?.(summary);
        break;
      }
    }
  }
}
