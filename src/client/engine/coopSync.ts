/** Co-op: applies server messages (match start, snapshots, binary events, upgrades, match end) to the GameEngine, and the per-frame co-op update. */
import { createWaveBannerState, updateWaveBanner } from './waveBanner';
import { formatBig, formatMult } from '@shared/bigNumber';
import { ABILITIES } from '@shared/data/abilities';
import { getGoldenSpoonMult } from '@shared/data/cakeStack';
import { getArtifactDef } from '@shared/data/artifacts';
import { BOSSES } from '@shared/data/enemies';
import { PALETTE } from '@shared/data/palette';
import { SYNERGIES, getEvolutionBranchDef } from '@shared/data/synergies';
import type { AbilityId, ArtifactId } from '@shared/data/types';
import { type BinaryCombatEvent, type ServerControlMessage, type WireSnapshot } from '@shared/protocol';
import { buildComputedStats, ENDLESS_MASTERY_CARDS } from '@shared/sim/progression';
import {
  isRu,
  trBossName,
  trBossTitle,
  trBranchName,
} from '../i18n';
import type { GameEngine } from './game';
import { getEnemyAccentColor, damageNumberColor, createInitialCoopProgression } from './gameConstants';
import { spawnHitBurst, spawnDeathPuff, spawnGroundDecal, updateGroundDecals, emitProjectileTrails, updateParticles, updateFloatingNumbers } from './effects';

export function handleCoopMatchStarted(
  g: GameEngine,
  msg: Extract<ServerControlMessage, { type: 'MATCH_STARTED' }>
): void {
  g.sessionMode = 'coop';
  g.coopPauseOpen = false;
  g.coopPendingUpgrade = null;
  g.coopWorld = null;
  g.coopLastBossEnemyId = -1;
  g.coopCakeCue = { bosses: 0, level: 1, sugar: 0 };
  g.coopVisualTimeSec = 0;
  g.coopVfx.reset();
  g.floatingNumbers.length = 0;
  g.particles.length = 0;
  g.groundDecals.length = 0;
  g.heroAttackTimers.clear();
  g.bossAlertTimer = 0;
  g.waveBanner = createWaveBannerState();

  g.camera.x = 0;
  g.camera.y = 0;
  g.camera.shakeIntensity = 0;
  g.camera.shakeTimeLeft = 0;
  g.camera.shakeOffsetX = 0;
  g.camera.shakeOffsetY = 0;

  const selfSlot = g.net.getSlotId();
  const myInfo = msg.roomState.players.find((p) => p.slotId === selfSlot);
  g.coopProgression = createInitialCoopProgression(myInfo?.heroId ?? 'mage');

  g.callbacks.onCoopUpgradeChoices?.(null);
  g.callbacks.onCoopPauseToggle?.(false);
  g.setState('playing');
}

export function handleCoopReconnected(
  g: GameEngine,
  msg: Extract<ServerControlMessage, { type: 'RECONNECTED' }>
): void {
  if (msg.roomState.status === 'playing' && g.coopState !== 'playing') {
    g.sessionMode = 'coop';
    g.setState('playing');
  }
  if (typeof msg.activeFusions === 'number') {
    g.coopProgression.syncedActiveFusions = msg.activeFusions;
  }
  if (msg.personalUpgrade) {
    if (typeof msg.personalUpgrade.activeFusions === 'number') {
      g.coopProgression.syncedActiveFusions = msg.personalUpgrade.activeFusions;
    }
    g.coopPendingUpgrade = {
      batchId: msg.personalUpgrade.batchId,
      source: msg.personalUpgrade.source,
      choices: msg.personalUpgrade.choices,
      pendingQueueCount: msg.personalUpgrade.pendingQueueCount,
      rerollsLeft: msg.personalUpgrade.rerollsLeft ?? 0,
      pickInFlight: false,
    };
    g.callbacks.onCoopUpgradeChoices?.(g.coopPendingUpgrade);
  } else {
    g.coopPendingUpgrade = null;
    g.callbacks.onCoopUpgradeChoices?.(null);
  }
}

export function handleCoopSnapshot(
  g: GameEngine,
  snap: WireSnapshot,
  prev: WireSnapshot | null
): void {
  const selfId = g.net.getSlotId() || snap.selfPlayerId;
  const currSelf = snap.players.find((p) => p.id === selfId);
  const prevSelf = prev?.players.find((p) => p.id === selfId);

  if (currSelf && prevSelf) {
    // Personal XP gain chime
    if (snap.selfXp > prev!.selfXp || currSelf.level > prevSelf.level) {
      g.audio.playXp(currSelf.level > prevSelf.level ? 3 : 1);
    }

    // Personal level-up burst
    if (currSelf.level > prevSelf.level) {
      g.audio.playLevelUp();
      g.spawnRingParticle(currSelf.x, currSelf.y, PALETTE.butter, 96, 0.42);
      g.spawnParticles(currSelf.x, currSelf.y, PALETTE.butter, 18, {
        speedMin: 70,
        speedMax: 190,
      });
      g.spawnFloatingText(
        currSelf.x,
        currSelf.y - 30,
        isRu() ? `УРОВЕНЬ ${currSelf.level}!` : `LEVEL ${currSelf.level}!`,
        PALETTE.butter,
        true
      );
    }

    // Local player damage feedback
    if (currSelf.hpPct < prevSelf.hpPct) {
      g.audio.playPlayerHit();
      g.addScreenShake(4.8, 0.16);
      g.net.triggerPlayerHitFlash(selfId, 0.16);
      g.spawnParticles(currSelf.x, currSelf.y, PALETTE.coral, 8, {
        speedMin: 50,
        speedMax: 140,
      });
    } else if (currSelf.hpPct >= prevSelf.hpPct + 8) {
      g.audio.playPickup();
      g.spawnParticles(currSelf.x, currSelf.y, PALETTE.mintLight, 8, {
        speedMin: 35,
        speedMax: 100,
      });
    }
  }

  // Detect newly spawned Boss for alert banner + siren SFX
  if (snap.boss && snap.boss.enemyId !== g.coopLastBossEnemyId) {
    g.coopLastBossEnemyId = snap.boss.enemyId;
    const bossDef = BOSSES[snap.boss.bossId];
    const bossEnemy = snap.enemies.find((e) => e.id === snap.boss!.enemyId);
    g.audio.playBossAlert();
    g.addScreenShake(5.5, 0.32);
    if (bossEnemy) {
      g.spawnRingParticle(bossEnemy.x, bossEnemy.y, bossDef.accentColor, 145, 0.55);
      g.spawnParticles(bossEnemy.x, bossEnemy.y, bossDef.accentColor, 26, {
        speedMin: 75,
        speedMax: 220,
        sizeMin: 4,
        sizeMax: 8,
      });
    }
    g.bossAlertTimer = 3.2;
    g.bossAlertTitle = trBossName(bossDef.id, bossDef.name).toUpperCase();
    g.bossAlertSubtitle = trBossTitle(bossDef.id, bossDef.title);
    g.bossAlertColor = bossDef.accentColor;
  } else if (!snap.boss) {
    g.coopLastBossEnemyId = -1;
  }
}

export function handleCoopBinaryEvents(g: GameEngine, events: readonly BinaryCombatEvent[]): void {
  const players = g.coopWorld?.players ?? [];
  const enemies = g.coopWorld?.enemies ?? [];
  const selfPlayer = g.getCoopLocalPlayer();

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    switch (ev.type) {
      case 'AbilityFired': {
        const selfSlotId = g.coopWorld?.selfSlotId ?? g.net.getSlotId();
        if (ev.playerId > 0) {
          g.triggerHeroAttack(ev.playerId);
        }
        g.coopVfx.spawnFromAbilityFired(
          ev,
          players,
          enemies,
          ev.playerId === selfSlotId ? g.coopProgression.computedStats.areaMult : 1
        );
        if (
          ev.isDoubleCast &&
          (ev.playerId === selfSlotId || g.coopVfx.getTeammateEffectsMode() !== 'off')
        ) {
          g.spawnRingParticle(ev.x, ev.y, PALETTE.babyBlue, 38, 0.25);
        }
        if (
          g.graphicsQuality === 'high' &&
          (ev.abilityId === 'cataclysm' ||
            ev.abilityId === 'ground_slam' ||
            ev.abilityId === 'earth_spike' ||
            ev.abilityId === 'divine_judgment' ||
            ev.abilityId.includes('meteor'))
        ) {
          spawnGroundDecal(g, ev.x, ev.y, 'scorch', PALETTE.outline, 2.4, 4.8);
          g.addScreenShake(2.6, 0.14);
        }
        break;
      }

      case 'DamageNumber': {
        g.net.triggerEnemyHitFlash(ev.enemyId, 0.11);
        const selfSlotId = g.coopWorld?.selfSlotId ?? g.net.getSlotId();
        const isOwnHit =
          ev.playerId !== undefined && ev.playerId !== 0 && ev.playerId === selfSlotId;
        // Suppress floating damage numbers from teammates' hits to keep mobile FPS crisp
        if (isOwnHit) {
          g.telemetry.recordDamage(ev.sourceId ?? 'coop_other', ev.amount, ev.isCrit);
          g.spawnFloatingText(
            ev.x + (Math.random() - 0.5) * 14,
            ev.y - 16,
            ev.shattered ? `${formatBig(ev.amount)}!` : formatBig(ev.amount),
            damageNumberColor(ev.isCrit, ev.doubleDip ? 2 : ev.isCrit ? 1 : 0, ev.shattered),
            ev.isCrit || ev.shattered
          );
        }
        if (isOwnHit || g.coopVfx.getTeammateEffectsMode() !== 'off') {
          spawnHitBurst(g, 
            ev.x,
            ev.y,
            ev.shattered ? PALETTE.babyBlueLight : PALETTE.cream,
            ev.isCrit || ev.shattered,
            isOwnHit
          );
        }
        if (!ev.silent) {
          // Only play hit SFX for impacts near our camera so far-off teammates stay clean
          const nearCam =
            !selfPlayer ||
            Math.hypot(ev.x - selfPlayer.x, ev.y - selfPlayer.y) <= 580;
          if (nearCam) {
            g.audio.playHit(ev.isCrit);
          }
        }
        break;
      }

      case 'EnemyKilled': {
        const accent = getEnemyAccentColor(ev.enemyType);
        if (ev.isBoss) {
          g.spawnRingParticle(ev.x, ev.y, accent, 165, 0.55);
          g.spawnRingParticle(ev.x, ev.y, PALETTE.butter, 115, 0.45);
          spawnDeathPuff(g, ev.x, ev.y, accent, 3);
          g.spawnParticles(ev.x, ev.y, accent, 24, {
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
          spawnGroundDecal(g, ev.x, ev.y, 'frosting', accent, 4.2, 6.5);
          g.spawnFloatingText(
            ev.x,
            ev.y - 44,
            isRu() ? 'БОСС ПОВЕРЖЕН!' : 'BOSS DEFEATED!',
            PALETTE.butter,
            true
          );
          g.addScreenShake(8.0, 0.4);
          g.audio.playPickup();
        } else {
          spawnDeathPuff(g, ev.x, ev.y, accent, 1);
          g.spawnParticles(ev.x, ev.y, accent, 7, {
            speedMin: 48,
            speedMax: 140,
            sizeMin: 4,
            sizeMax: 7,
            shape: 'debris',
          });
        }
        break;
      }

      case 'BossTelegraph': {
        g.coopVfx.recordBossTelegraphEvent(ev);
        if (
          g.graphicsQuality === 'high' &&
          (ev.attackId === 'mochi_leap_slam' || ev.attackId === 'macaron_mint_slam')
        ) {
          spawnGroundDecal(g, 
            ev.x,
            ev.y,
            'frosting',
            ev.attackId === 'macaron_mint_slam' ? PALETTE.mint : PALETTE.rose,
            3.2,
            5.5
          );
          g.addScreenShake(3.2, 0.16);
        }
        break;
      }

      case 'BossHazard': {
        g.coopVfx.recordBossHazardEvent(ev);
        break;
      }

      case 'PlayerDowned': {
        g.audio.playPlayerHit();
        g.spawnRingParticle(ev.x, ev.y, PALETTE.lavenderLight, 76, 0.48);
        g.spawnParticles(ev.x, ev.y, PALETTE.lavender, 14, {
          speedMin: 45,
          speedMax: 135,
        });
        g.spawnFloatingText(ev.x, ev.y - 26, isRu() ? 'ПАЛ!' : 'DOWNED!', PALETTE.coral, true);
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
        g.spawnFloatingText(
          ev.x,
          ev.y - 30,
          ev.reason === 'boss_kill'
            ? isRu()
              ? 'ВОСКРЕШЕНИЕ БОССОМ!'
              : 'BOSS REVIVE!'
            : isRu()
            ? 'ВОСКРЕШЁН!'
            : 'REVIVED!',
          PALETTE.mint,
          true
        );
        break;
      }

      case 'ProjectileSpawned': {
        g.coopVfx.spawnReplicatedProjectile(ev);
        break;
      }

      case 'ProjectileMoved': {
        g.coopVfx.moveReplicatedProjectile(ev);
        break;
      }

      case 'ProjectileDespawned': {
        g.coopVfx.despawnReplicatedProjectile(ev);
        break;
      }
    }
  }
}

export function handleCoopUpgradeChoices(
  g: GameEngine,
  msg: Extract<ServerControlMessage, { type: 'UpgradeChoices' }>
): void {
  if (msg.slotId === g.net.getSlotId()) g.telemetry.noteOffered(msg.choices);
  const isNewBatch =
    !g.coopPendingUpgrade || g.coopPendingUpgrade.batchId !== msg.batchId;
  if (isNewBatch && msg.source === 'boss_chest') {
    g.audio.playSynergy();
    const lp = g.getCoopLocalPlayer();
    if (lp) {
      g.spawnRingParticle(lp.x, lp.y, PALETTE.butter, 125, 0.45);
      g.spawnFloatingText(lp.x, lp.y - 34, isRu() ? 'СУНДУК БОССА!' : 'BOSS CHEST!', PALETTE.butter, true);
    }
  }
  if (typeof msg.activeFusions === 'number') {
    g.coopProgression.syncedActiveFusions = msg.activeFusions;
  }
  g.coopPendingUpgrade = {
    batchId: msg.batchId,
    source: msg.source,
    choices: msg.choices,
    pendingQueueCount: msg.pendingQueueCount,
    rerollsLeft: msg.rerollsLeft ?? 0,
    pickInFlight: false,
  };
  g.callbacks.onCoopUpgradeChoices?.(g.coopPendingUpgrade);
}

export function handleCoopUpgradeApplied(
  g: GameEngine,
  msg: Extract<ServerControlMessage, { type: 'UpgradeApplied' }>
): void {
  const selfSlot = g.net.getSlotId();
  if (msg.slotId !== selfSlot) {
    return;
  }
  g.telemetry.recordPick(msg);

  const prog = g.coopProgression;
  const lp = g.getCoopLocalPlayer();

  if (typeof msg.activeFusions === 'number') {
    prog.syncedActiveFusions = msg.activeFusions;
  }

  if (msg.kind === 'ability' && msg.abilityId) {
    const ab = ABILITIES[msg.abilityId];
    const nextLv = msg.nextLevel ?? 1;
    const existing = prog.activeSlots.find(
      (s) => s.kind === 'ability' && s.id === msg.abilityId
    );
    if (existing) {
      existing.level = nextLv;
    } else {
      prog.activeSlots.push({
        kind: 'ability',
        id: msg.abilityId,
        level: nextLv,
        cooldownTimer: 0,
      });
    }
    if (nextLv === 5) {
      prog.globalPassives.push({
        id: ab.lv5Passive.id,
        sourceType: 'ability_lv5',
        sourceId: ab.id,
        sourceName: `${ab.name} Lv 5`,
        label: ab.lv5Passive.label,
        modifiers: ab.lv5Passive.modifiers,
      });
    } else if (nextLv === 10) {
      prog.globalPassives.push({
        id: ab.lv10Passive.id,
        sourceType: 'ability_lv10',
        sourceId: ab.id,
        sourceName: `${ab.name} Lv 10`,
        label: ab.lv10Passive.label,
        modifiers: ab.lv10Passive.modifiers,
      });
    }
  } else if (msg.kind === 'synergy' && msg.synergyId) {
    const syn = SYNERGIES[msg.synergyId];
    const branch = getEvolutionBranchDef(msg.branchId ?? msg.synergyId);
    for (const reqId of syn.requires) {
      prog.consumedAbilities.add(reqId);
    }
    prog.activeSlots = prog.activeSlots.filter(
      (s) => !(s.kind === 'ability' && syn.requires.includes(s.id as AbilityId))
    );
    prog.fusionSlots.push({
      kind: 'synergy',
      id: syn.id,
      branchId: branch.id,
      level: 1,
      cooldownTimer: 0,
    });
    prog.ownedSynergies.add(syn.id);
    prog.syncedActiveFusions = Math.max(prog.syncedActiveFusions, prog.ownedSynergies.size);
    prog.globalPassives.push({
      id: branch.bonusPassive.id,
      sourceType: 'synergy',
      sourceId: branch.id,
      sourceName: `${branch.name} (${branch.role})`,
      label: branch.bonusPassive.label,
      modifiers: branch.bonusPassive.modifiers,
    });
    g.audio.playSynergy();
    if (lp) {
      g.spawnRingParticle(lp.x, lp.y, branch.color, 130, 0.5);
      g.spawnParticles(lp.x, lp.y, branch.color, 24, { speedMin: 75, speedMax: 220 });
      g.spawnFloatingText(
        lp.x,
        lp.y - 34,
        `${trBranchName(branch.synergyId, branch.branch, branch.name).toUpperCase()}!`,
        branch.color,
        true
      );
    }
  } else if (msg.kind === 'artifact' && msg.artifactId) {
    const art = getArtifactDef(msg.artifactId as ArtifactId);
    if (!art.isFallback && !prog.ownedArtifacts.includes(art.id)) {
      prog.ownedArtifacts.push(art.id);
    }
    if (!art.isFallback) {
      prog.globalPassives.push({
        id: `${art.passive.id}_${prog.globalPassives.length}`,
        sourceType: 'artifact',
        sourceId: art.id,
        sourceName: art.name,
        label: art.passive.label,
        modifiers: art.passive.modifiers,
      });
    }
    g.audio.playSynergy();
    if (lp) {
      g.spawnRingParticle(lp.x, lp.y, art.color, 110, 0.45);
      g.spawnParticles(lp.x, lp.y, art.color, 20, { speedMin: 65, speedMax: 195 });
    }
  } else if (msg.kind === 'overcharge') {
    const slot = msg.synergyId
      ? prog.fusionSlots.find((s) => s.kind === 'synergy' && s.id === msg.synergyId)
      : prog.activeSlots.find((s) => s.kind === 'ability' && s.id === msg.abilityId);
    if (slot) {
      slot.overcharge = msg.nextLevel ?? (slot.overcharge ?? 0) + 1;
    }
    if (lp) {
      g.spawnRingParticle(lp.x, lp.y, PALETTE.lavender, 90, 0.35);
      g.spawnFloatingText(
        lp.x,
        lp.y - 34,
        `${isRu() ? 'ПЕРЕГРУЗКА' : 'OVERCHARGE'} ★${slot?.overcharge ?? 1}`,
        PALETTE.lavender,
        true
      );
    }
  } else if (msg.kind === 'mastery') {
    prog.masteryCount += 1;
    const card = ENDLESS_MASTERY_CARDS.find(
      (c) => c.title === msg.title || c.shortTitle === msg.shortTitle
    );
    if (card?.masteryModifiers) {
      prog.globalPassives.push({
        id: `mastery_${prog.masteryCount}`,
        sourceType: 'mastery',
        sourceId: card.masteryId ?? 'mastery',
        sourceName: card.title,
        label: card.shortTag,
        modifiers: card.masteryModifiers,
      });
    }
  }

  prog.computedStats = buildComputedStats({
    heroId: prog.heroId,
    activeSlots: prog.activeSlots,
    globalPassives: prog.globalPassives,
    ownedArtifacts: prog.ownedArtifacts,
    retributionBuffTimer: 0,
    level: lp?.level ?? 1,
    ownedSynergies: prog.ownedSynergies,
    goldenSpoons: g.coopWorld?.bossesDefeated ?? 0,
  }, { coop: true });

  // Clear active strip immediately when no more queued batches remain
  if (msg.remainingQueueCount === 0) {
    g.coopPendingUpgrade = null;
    g.callbacks.onCoopUpgradeChoices?.(null);
  }
}

export function handleCoopMatchEnd(
  g: GameEngine,
  victory: boolean,
  msg:
    | Extract<ServerControlMessage, { type: 'GameOver' }>
    | Extract<ServerControlMessage, { type: 'Victory' }>
): void {
  g.coopPendingUpgrade = null;
  g.coopPauseOpen = false;
  g.callbacks.onCoopUpgradeChoices?.(null);
  g.callbacks.onCoopPauseToggle?.(false);
  g.setState('gameover');
  g.callbacks.onCoopMatchEnd?.({
    victory,
    elapsedRunSec: msg.elapsedRunSec,
    kills: msg.kills,
    bossesDefeated: msg.bossesDefeated,
    players: msg.players,
  });
}

export function updateCoop(g: GameEngine, dt: number, nowMs: number): void {
  g.coopVisualTimeSec += dt;
  if (g.bossAlertTimer > 0) {
    g.bossAlertTimer = Math.max(0, g.bossAlertTimer - dt);
  }
  updateWaveBanner(g, g.coopWorld?.waveTheme ?? 'mixed', dt);

  const move = g.input.getMoveVector();
  const aimMode = g.input.getAimMode();
  const manualAim = aimMode === 'mouse' && g.input.hasMousePosition();
  const selfPlayerPrev = g.getCoopLocalPlayer();

  let aimAngle = g.coopLastAimAngle;
  if (manualAim && selfPlayerPrev) {
    const mouseWorld = g.input.getMouseWorld(
      g.camera.x,
      g.camera.y,
      g.viewportWidth,
      g.viewportHeight
    );
    aimAngle = Math.atan2(mouseWorld.y - selfPlayerPrev.y, mouseWorld.x - selfPlayerPrev.x);
    g.coopLastAimAngle = aimAngle;
  } else if (move.x !== 0 || move.y !== 0) {
    aimAngle = Math.atan2(move.y, move.x);
    g.coopLastAimAngle = aimAngle;
  }

  // Stream binary input at 20-30 Hz (or immediately on change)
  g.net.sendInput(move.x, move.y, aimAngle, manualAim, nowMs);

  // Sample 60 FPS interpolated world with gentle local prediction/reconciliation
  const moveSpeed = g.coopProgression.computedStats.moveSpeed;
  g.coopWorld = g.net.sampleInterpolatedWorld(nowMs, dt, move.x, move.y, moveSpeed);
  if (g.coopWorld && g.coopState === 'playing') g.tickTelemetry();

  if (g.coopWorld) {
    const bossEnemy = g.coopWorld.boss
      ? g.coopWorld.enemies.find((e) => e.id === g.coopWorld!.boss!.enemyId)
      : undefined;
    g.coopVfx.syncBossState(g.coopWorld.boss, bossEnemy, dt);
    g.coopVfx.update(dt, g.coopWorld.players, g.coopWorld.enemies);
    emitProjectileTrails(g, dt, g.coopVfx.getActiveProjectiles());

    const selfPlayer = g.getCoopLocalPlayer();
    if (selfPlayer) {
      g.updateCameraToward(selfPlayer.x, selfPlayer.y, dt);
      syncCoopCakeStackCues(g, selfPlayer.x, selfPlayer.y, selfPlayer.level, selfPlayer.sugar);
    }
  }

  g.updateHeroAttackTimers(dt);
  updateGroundDecals(g, dt);
  updateParticles(g, dt);
  updateFloatingNumbers(g, dt);
}

/**
 * Co-op Cake Stack feedback: the server does not replicate VfxText, so derive
 * Golden Spoon (boss kill) and Sugar Cube (Sugar gained beyond level-ups) cues locally.
 */
export function syncCoopCakeStackCues(g: GameEngine, x: number, y: number, level: number, sugar: number): void {
  if (!g.coopWorld) return;
  const cue = g.coopCakeCue;
  const bosses = g.coopWorld.bossesDefeated;
  if (bosses > cue.bosses) {
    g.spawnFloatingText(
      x,
      y - 46,
      `${isRu() ? 'ЗОЛОТАЯ ЛОЖКА' : 'GOLDEN SPOON'} ${formatMult(getGoldenSpoonMult(bosses))}`,
      PALETTE.butter,
      true
    );
    g.spawnRingParticle(x, y, PALETTE.butter, 120, 0.45);
  }
  const levelSugar = Math.max(0, level - cue.level);
  const cubeSugar = sugar - cue.sugar - levelSugar;
  if (cue.sugar > 0 && cubeSugar > 0) {
    g.spawnFloatingText(
      x,
      y - 30,
      `+${cubeSugar} ${isRu() ? 'САХАРА' : 'SUGAR'}`,
      PALETTE.butterLight,
      false
    );
  }
  cue.bosses = bosses;
  cue.level = level;
  cue.sugar = sugar;
}
