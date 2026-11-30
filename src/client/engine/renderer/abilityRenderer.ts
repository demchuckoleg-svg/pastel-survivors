import { PALETTE } from '@shared/data/palette';
import { getBrawlerPunchMetrics } from '@shared/sim/math';
import type { AbilityRenderState } from '@shared/sim/types';
import {
  drawPixelSegment,
  drawPixelShadow,
  drawPixelSprite,
  drawRotatedPixelSprite,
  drawTintedPixelRing,
  getSprites,
  getTintedSprite,
  type SpriteAtlas,
} from '../../art/sprites';

/**
 * Client-only Canvas 2D pixel-art renderer for AbilityRunner combat effects
 * (ground layer + foreground layer). Zero vector arcs/paths/strokes.
 */
export class AbilityRenderer {
  // ==========================================================================
  // RENDERING (EXPLICIT Z-LAYERS: GROUND ZONES, PROJECTILES, COMPANIONS, BARS)
  // ==========================================================================

  /**
   * Layer 2: Renders player ground zones, auras, novas, trails, and strike ground marks
   * using 16x16 pixel-art sprites.
   */
  public renderPlayerGroundZones(
    state: AbilityRenderState,
    ctx2d: CanvasRenderingContext2D,
    worldToScreen: (wx: number, wy: number) => { x: number; y: number },
    sprites: SpriteAtlas
  ): void {
    const vfx = sprites.vfx;

    // 1. Lingering Alchemist Zones (Healing Mist, Acid Pool, Gravity Vortex, Sanctuary Choir, Caustic Singularity)
    for (let i = 0; i < state.zones.length; i++) {
      const z = state.zones[i];
      const pos = worldToScreen(z.x, z.y);
      const fadeIn = Math.min(1, z.age / 0.2);
      const fadeOut = Math.min(1, (z.maxLife - z.age) / 0.35);
      const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
      const pulse = 1 + Math.sin(z.age * 5.2 + i) * 0.04;
      const r = z.radius * pulse;

      // Soft pastel pixel cloud / pool fill
      const fillAlpha =
        alpha * (z.visualKind === 'healing_mist' || z.visualKind === 'sanctuary_choir' ? 0.24 : 0.28);
      drawTintedPixelRing(ctx2d, vfx.zoneFill, pos.x, pos.y, r, z.color, fillAlpha);

      // Inner swirling vortex or bubbling pixel ring
      if (z.visualKind === 'gravity_vortex' || z.visualKind === 'caustic_singularity') {
        const spin = z.age * 3.8;
        drawTintedPixelRing(ctx2d, vfx.zoneVortex, pos.x, pos.y, r * 0.68, z.ringColor, alpha * 0.72, spin);
        drawTintedPixelRing(ctx2d, vfx.zoneVortex, pos.x, pos.y, r * 0.36, PALETTE.cream, alpha * 0.65, -spin * 1.4);
      } else {
        drawTintedPixelRing(ctx2d, vfx.zoneFill, pos.x, pos.y, r * 0.55, z.ringColor, alpha * 0.38);
      }

      // Crisp pastel dashed pixel boundary
      drawTintedPixelRing(ctx2d, vfx.zoneRingDashed, pos.x, pos.y, r, z.ringColor, alpha * 0.85, z.age * 0.35);
    }

    // 2. Deployed Alchemist Totem Support / Revive Aura Rings
    for (let i = 0; i < state.totems.length; i++) {
      const t = state.totems[i];
      const pos = worldToScreen(t.x, t.y);
      const pulse = 1 + Math.sin(t.age * 4.5) * 0.04;
      const fillColor = t.isAegisLantern ? PALETTE.butter : PALETTE.mintLight;
      const ringColor = t.isAegisLantern ? PALETTE.butter : PALETTE.mint;

      drawTintedPixelRing(ctx2d, vfx.zoneFill, pos.x, pos.y, t.radius * pulse, fillColor, 0.14);
      drawTintedPixelRing(ctx2d, vfx.zoneRingDashed, pos.x, pos.y, t.radius * pulse, ringColor, 0.78, t.age * 0.4);
    }

    // 3. Expanding Novas
    for (let i = 0; i < state.novas.length; i++) {
      const n = state.novas[i];
      const pos = worldToScreen(n.x, n.y);
      const alpha = Math.max(0, 1 - n.age / n.maxLife);

      drawTintedPixelRing(ctx2d, vfx.zoneFill, pos.x, pos.y, n.currentRadius, n.color, alpha * 0.32);
      drawTintedPixelRing(ctx2d, vfx.novaRing, pos.x, pos.y, n.currentRadius + 2, PALETTE.outline, alpha * 0.72);
      drawTintedPixelRing(ctx2d, vfx.novaRing, pos.x, pos.y, n.currentRadius, n.ringColor, alpha * 0.92);
    }

    // 4. Ground Trails & Afterimages
    for (let i = 0; i < state.trails.length; i++) {
      const tr = state.trails[i];
      const alpha = Math.max(0, 1 - tr.age / tr.maxLife);
      const s1 = worldToScreen(tr.x, tr.y);

      if (tr.kind === 'afterimage' && tr.heroId) {
        ctx2d.save();
        ctx2d.globalAlpha = alpha * 0.55;
        drawPixelSprite(
          ctx2d,
          sprites.heroes[tr.heroId][0],
          s1.x,
          s1.y,
          2,
          Boolean(tr.facingLeft),
          true
        );
        ctx2d.restore();
      } else {
        const s2 = worldToScreen(tr.x2, tr.y2);
        drawPixelSegment(ctx2d, vfx.trailSegment, s1.x, s1.y, s2.x, s2.y, tr.radius * 1.4, tr.color, alpha * 0.68);
        drawPixelSegment(ctx2d, vfx.beamCore, s1.x, s1.y, s2.x, s2.y, Math.max(4, tr.radius * 0.65), PALETTE.white, alpha * 0.88);
      }
    }

    // 5. Strikes & Rain Telegraphs / Ground Craters
    for (let i = 0; i < state.strikes.length; i++) {
      const s = state.strikes[i];
      const pos = worldToScreen(s.x, s.y);

      if (!s.impacted) {
        const progress = Math.min(1, s.elapsed / Math.max(0.01, s.delay));
        drawTintedPixelRing(ctx2d, vfx.zoneFill, pos.x, pos.y, Math.max(4, s.radius * progress), s.color, 0.25 + progress * 0.25);
        drawTintedPixelRing(ctx2d, vfx.zoneRingDashed, pos.x, pos.y, s.radius, s.color, 0.82);
      } else {
        const lingerAlpha = Math.max(0, 1 - (s.elapsed - s.delay) / Math.max(0.01, s.lingerTime));
        drawTintedPixelRing(ctx2d, vfx.zoneFill, pos.x, pos.y, s.radius, s.color, lingerAlpha * 0.42);
        drawTintedPixelRing(ctx2d, vfx.zoneRingSolid, pos.x, pos.y, s.radius, PALETTE.outline, lingerAlpha * 0.88);
      }
    }
  }

  /**
   * Layer 4: Renders deployed companion turrets and Alchemist totem lantern bodies
   * using 16x16 pixel-art sprites and pixel-art ground shadows.
   */
  public renderCompanions(
    state: AbilityRenderState,
    ctx2d: CanvasRenderingContext2D,
    worldToScreen: (wx: number, wy: number) => { x: number; y: number },
    sprites: SpriteAtlas = getSprites()
  ): void {
    const vfx = sprites.vfx;

    // 1. Deployed Turrets
    for (let i = 0; i < state.turrets.length; i++) {
      const t = state.turrets[i];
      const pos = worldToScreen(t.x, t.y);

      drawPixelShadow(ctx2d, 'medium', pos.x, pos.y + 11, 2, 0.75);
      drawPixelSprite(
        ctx2d,
        t.isArtillery ? vfx.turretArtillery : vfx.turretBase,
        pos.x,
        pos.y,
        2
      );
      drawRotatedPixelSprite(
        ctx2d,
        t.isArtillery ? vfx.turretBarrelDual : vfx.turretBarrel,
        pos.x,
        pos.y,
        t.angle,
        2
      );
    }

    // 2. Deployed Alchemist Totem Lanterns
    for (let i = 0; i < state.totems.length; i++) {
      const t = state.totems[i];
      const pos = worldToScreen(t.x, t.y);
      const bob = Math.round(Math.sin(t.age * 4.5 + i) * 1.5);

      drawPixelShadow(ctx2d, 'medium', pos.x, pos.y + 12, 1.75, 0.7);
      drawPixelSprite(
        ctx2d,
        t.isAegisLantern ? vfx.totemAegis : vfx.totemMint,
        pos.x,
        pos.y - 2 + bob,
        2
      );
    }
  }

  /**
   * Layer 6: Renders lifetime bars under deployed turrets and totems.
   */
  public renderCompanionBars(
    state: AbilityRenderState,
    ctx2d: CanvasRenderingContext2D,
    worldToScreen: (wx: number, wy: number) => { x: number; y: number }
  ): void {
    for (let i = 0; i < state.turrets.length; i++) {
      const t = state.turrets[i];
      const pos = worldToScreen(t.x, t.y);
      const lifeRatio = Math.max(0, 1 - t.age / t.maxLife);
      const bw = 24;
      const bx = Math.round(pos.x - bw / 2);
      const by = Math.round(pos.y + 15);
      ctx2d.fillStyle = PALETTE.outline;
      ctx2d.fillRect(bx - 1, by - 1, bw + 2, 5);
      ctx2d.fillStyle = PALETTE.creamDark;
      ctx2d.fillRect(bx, by, bw, 3);
      ctx2d.fillStyle = t.isArtillery ? PALETTE.mint : PALETTE.butter;
      ctx2d.fillRect(bx, by, Math.round(bw * lifeRatio), 3);
    }

    for (let i = 0; i < state.totems.length; i++) {
      const t = state.totems[i];
      const pos = worldToScreen(t.x, t.y);
      const lifeRatio = Math.max(0, 1 - t.age / t.maxLife);
      const bw = 24;
      const bx = Math.round(pos.x - bw / 2);
      const by = Math.round(pos.y + 15);
      ctx2d.fillStyle = PALETTE.outline;
      ctx2d.fillRect(bx - 1, by - 1, bw + 2, 5);
      ctx2d.fillStyle = PALETTE.creamDark;
      ctx2d.fillRect(bx, by, bw, 3);
      ctx2d.fillStyle = t.isAegisLantern ? PALETTE.butter : PALETTE.mint;
      ctx2d.fillRect(bx, by, Math.round(bw * lifeRatio), 3);
    }
  }

  /**
   * Layer 3: Renders player projectiles, beams, melee arcs, lightning chains,
   * and falling meteors/hammers/arrows/spikes as 16x16 pixel-art sprites.
   */
  public renderPlayerProjectilesAndBeams(
    state: AbilityRenderState,
    ctx2d: CanvasRenderingContext2D,
    playerX: number,
    playerY: number,
    worldToScreen: (wx: number, wy: number) => { x: number; y: number },
    sprites: SpriteAtlas
  ): void {
    const pScreen = worldToScreen(playerX, playerY);
    const vfx = sprites.vfx;

    // 1. Melee Arcs (Greatsword Cleave, Shield Bash, Whipped Knuckles, Caramel Uppercut)
    for (let i = 0; i < state.meleeArcs.length; i++) {
      const arc = state.meleeArcs[i];
      const progress = Math.min(1, arc.age / arc.maxLife);
      const alpha = Math.max(0, 1 - progress * 0.85);
      const isBrawler = arc.visualKind === 'knuckle' || arc.visualKind === 'uppercut';
      const brawlerMetrics = isBrawler ? getBrawlerPunchMetrics(arc.radius) : null;
      const fwd = brawlerMetrics ? brawlerMetrics.forwardOffset : arc.forwardOffset ?? 0;
      const drawX = pScreen.x + Math.cos(arc.angle) * fwd;
      const drawY = pScreen.y + Math.sin(arc.angle) * fwd;
      const slashScale = brawlerMetrics
        ? brawlerMetrics.slashScale
        : Math.min(3.4, Math.max(1.8, (arc.radius * 1.05) / 16));

      ctx2d.save();
      ctx2d.globalAlpha = alpha * 0.65;
      drawRotatedPixelSprite(
        ctx2d,
        getTintedSprite(vfx.slashArc, arc.color),
        drawX,
        drawY,
        arc.angle,
        slashScale
      );
      ctx2d.globalAlpha = alpha;
      drawRotatedPixelSprite(
        ctx2d,
        vfx.slashArc,
        drawX,
        drawY,
        arc.angle,
        slashScale * 0.92
      );
      ctx2d.restore();
    }

    // 2. Beams (Plasma Beam, Rail-Bow, Spear Thrust, Tempest Lance, Starlight Railgun)
    for (let i = 0; i < state.beams.length; i++) {
      const b = state.beams[i];
      const alpha = Math.max(0, 1 - (b.age / b.maxLife) * 0.75);
      const s1 = worldToScreen(b.x, b.y);
      const s2 = worldToScreen(
        b.x + Math.cos(b.angle) * b.length,
        b.y + Math.sin(b.angle) * b.length
      );
      const pulseW = Math.max(6, Math.min(36, b.width * (0.8 + 0.25 * Math.sin(b.age * 40))));

      drawPixelSegment(ctx2d, vfx.beamBody, s1.x, s1.y, s2.x, s2.y, pulseW + 4, PALETTE.outline, alpha * 0.65);
      drawPixelSegment(ctx2d, vfx.beamBody, s1.x, s1.y, s2.x, s2.y, pulseW, b.color, alpha * 0.9);
      drawPixelSegment(ctx2d, vfx.beamCore, s1.x, s1.y, s2.x, s2.y, Math.max(4, pulseW * 0.6), b.coreColor, alpha);

      // Spear sprite along thrust tip
      if (b.spriteId) {
        const tipFrac = Math.min(1, 0.4 + (b.age / b.maxLife) * 0.6);
        const tx = s1.x + (s2.x - s1.x) * tipFrac;
        const ty = s1.y + (s2.y - s1.y) * tipFrac;
        drawRotatedPixelSprite(ctx2d, sprites.projectiles[b.spriteId], tx, ty, b.angle, 2.0);
      }
    }

    // 3. Chain Lightning Arcs
    for (let i = 0; i < state.chains.length; i++) {
      const arc = state.chains[i];
      const alpha = Math.max(0, 1 - arc.age / arc.maxLife);
      const thickness = Math.max(8, Math.min(16, arc.lineWidth * 2.6));

      for (let pIdx = 0; pIdx < arc.points.length - 1; pIdx++) {
        const a = worldToScreen(arc.points[pIdx].x, arc.points[pIdx].y);
        const b = worldToScreen(arc.points[pIdx + 1].x, arc.points[pIdx + 1].y);
        drawPixelSegment(ctx2d, vfx.lightningSegment, a.x, a.y, b.x, b.y, thickness + 2, arc.color, alpha * 0.9, 18);
        drawPixelSegment(ctx2d, vfx.lightningSegment, a.x, a.y, b.x, b.y, thickness * 0.65, PALETTE.white, alpha, 18);
      }
    }

    // 4. Falling Meteors, Holy Hammers, Arrow Rain & Erupting Earth Spikes
    for (let i = 0; i < state.strikes.length; i++) {
      const s = state.strikes[i];
      const pos = worldToScreen(s.x, s.y);

      if (!s.impacted) {
        const progress = Math.min(1, s.elapsed / Math.max(0.01, s.delay));
        if (
          s.visualKind === 'meteor' ||
          s.visualKind === 'cataclysm_meteor' ||
          s.visualKind === 'holy_hammer' ||
          s.visualKind === 'divine_hammer'
        ) {
          const dropHeight = (1 - progress) * 240;
          const dropOffsetX =
            s.visualKind === 'meteor' || s.visualKind === 'cataclysm_meteor'
              ? (1 - progress) * 90
              : 0;
          const isMeteor = s.visualKind === 'meteor' || s.visualKind === 'cataclysm_meteor';
          const areaScale = isMeteor ? Math.max(0.65, Math.min(1.5, s.areaScale ?? 1)) : 1;
          const scale =
            (s.visualKind === 'cataclysm_meteor' || s.visualKind === 'divine_hammer' ? 2.4 : 2.0) *
            areaScale;
          if (s.spriteId) {
            drawRotatedPixelSprite(
              ctx2d,
              sprites.projectiles[s.spriteId],
              pos.x + dropOffsetX,
              pos.y - dropHeight,
              s.visualKind.includes('hammer') ? 0 : Math.PI * 0.65,
              scale
            );
          }
        } else if (s.visualKind === 'arrow_rain') {
          const dropHeight = (1 - progress) * 180;
          for (let k = -1; k <= 1; k++) {
            drawRotatedPixelSprite(
              ctx2d,
              sprites.projectiles.arrow,
              pos.x + k * 14 + (1 - progress) * 28,
              pos.y - dropHeight + Math.abs(k) * 10,
              Math.PI * 0.55,
              1.5
            );
          }
        }
      } else if (s.visualKind === 'earth_spike' || s.visualKind === 'ground_slam') {
        const lingerRatio = Math.max(
          0,
          1 - (s.elapsed - s.delay) / Math.max(0.01, s.lingerTime)
        );
        const spikeScale = Math.min(2.5, Math.max(1.3, (s.radius * 0.55) / 14)) * Math.min(1, lingerRatio * 2);
        ctx2d.save();
        ctx2d.globalAlpha = lingerRatio;
        drawPixelSprite(
          ctx2d,
          getTintedSprite(vfx.earthSpike, s.color),
          pos.x,
          pos.y - spikeScale * 4,
          spikeScale
        );
        ctx2d.restore();
      }
    }

    // 5. Active Projectiles (Linear, Homing, Boomerang, Ricochet, Dash, Spiral)
    for (let i = 0; i < state.projectiles.length; i++) {
      const proj = state.projectiles[i];
      const pos = worldToScreen(proj.x, proj.y);

      // Reaper's Pendulum pixel chain tether
      if (proj.tetherToPlayer) {
        drawPixelSegment(ctx2d, vfx.chainLink, pScreen.x, pScreen.y, pos.x, pos.y, 10, undefined, 0.9, 14);
      }

      // Firestorm swirling pixel cyclone halo
      if (proj.sourceId === 'firestorm') {
        drawTintedPixelRing(ctx2d, vfx.zoneFill, pos.x, pos.y, Math.min(48, proj.radius * 0.95), PALETTE.coral, 0.3);
        drawRotatedPixelSprite(
          ctx2d,
          vfx.projFirestormHalo,
          pos.x,
          pos.y,
          proj.rotation,
          Math.min(2.8, Math.max(1.5, (proj.radius * 1.05) / 16))
        );
      }

      if (proj.sourceId === 'wind_blade') {
        const sway = Math.sin(proj.age * 16) * 0.16;
        drawRotatedPixelSprite(
          ctx2d,
          vfx.projWindBlade,
          pos.x,
          pos.y,
          sway,
          Math.min(2.6, Math.max(1.6, (proj.radius * 0.9) / 16))
        );
      } else if (proj.kind === 'dash' && !proj.spriteId) {
        drawRotatedPixelSprite(
          ctx2d,
          getTintedSprite(vfx.projDashSlash, proj.color),
          pos.x,
          pos.y,
          proj.rotation,
          Math.min(2.6, Math.max(1.4, (proj.radius * 1.0) / 16))
        );
      } else if (proj.spriteId) {
        drawRotatedPixelSprite(
          ctx2d,
          sprites.projectiles[proj.spriteId],
          pos.x,
          pos.y,
          proj.rotation,
          Math.min(2.4, proj.scale)
        );
      } else {
        drawPixelSprite(
          ctx2d,
          getTintedSprite(vfx.projOrbGeneric, proj.color),
          pos.x,
          pos.y,
          Math.min(2.2, Math.max(1.1, (proj.radius * 1.1) / 14))
        );
      }
    }
  }

  /**
   * Layer 4: Renders orbiting weapons around the player (Gumball Orb, Orbiting Blades,
   * Chain Flail, Protective Ward, Eclipse Singularity, Whirlwind Tempest, Circling Fists) as 16x16 sprites.
   */
  public renderOrbitals(
    state: AbilityRenderState,
    ctx2d: CanvasRenderingContext2D,
    playerX: number,
    playerY: number,
    worldToScreen: (wx: number, wy: number) => { x: number; y: number },
    sprites: SpriteAtlas
  ): void {
    const pScreen = worldToScreen(playerX, playerY);
    const vfx = sprites.vfx;

    for (let i = 0; i < state.orbiters.length; i++) {
      const orb = state.orbiters[i];
      for (let k = 0; k < orb.count; k++) {
        const a = orb.baseAngle + (k * Math.PI * 2) / orb.count;
        const ix = playerX + Math.cos(a) * orb.orbitRadius;
        const iy = playerY + Math.sin(a) * orb.orbitRadius;
        const pos = worldToScreen(ix, iy);

        if (orb.visualKind === 'flail') {
          drawPixelSegment(ctx2d, vfx.chainLink, pScreen.x, pScreen.y, pos.x, pos.y, 10, undefined, 0.9, 14);
          drawRotatedPixelSprite(
            ctx2d,
            vfx.orbitalFlail,
            pos.x,
            pos.y,
            a * 2,
            Math.min(2.1, Math.max(1.4, (orb.itemRadius * 1.2) / 16))
          );
        } else if (orb.visualKind === 'fist') {
          drawRotatedPixelSprite(
            ctx2d,
            vfx.orbitalFist,
            pos.x,
            pos.y,
            a + Math.PI / 2,
            Math.min(2.0, Math.max(1.4, (orb.itemRadius * 1.15) / 16))
          );
        } else if (orb.visualKind === 'blade' || orb.visualKind === 'greatsword') {
          const isGreat = orb.visualKind === 'greatsword';
          drawRotatedPixelSprite(
            ctx2d,
            isGreat ? vfx.orbitalGreatsword : vfx.orbitalBlade,
            pos.x,
            pos.y,
            a + Math.PI / 2,
            isGreat ? 2.0 : 1.6
          );
        } else if (orb.visualKind === 'ward') {
          drawTintedPixelRing(ctx2d, vfx.zoneFill, pos.x, pos.y, Math.min(26, orb.itemRadius * 1.1), PALETTE.butterLight, 0.32);
          drawPixelSprite(
            ctx2d,
            vfx.orbitalWard,
            pos.x,
            pos.y,
            Math.min(2.0, Math.max(1.4, (orb.itemRadius * 1.2) / 16))
          );
        } else {
          if (orb.visualKind === 'singularity') {
            drawTintedPixelRing(ctx2d, vfx.zoneFill, pos.x, pos.y, Math.min(26, orb.itemRadius * 1.1), PALETTE.lavender, 0.35);
            drawRotatedPixelSprite(ctx2d, vfx.orbitalSingularity, pos.x, pos.y, a * 2, 2.0);
          } else if (orb.spriteId) {
            drawRotatedPixelSprite(
              ctx2d,
              sprites.projectiles[orb.spriteId],
              pos.x,
              pos.y,
              a * 2,
              1.9
            );
          } else {
            drawPixelSprite(
              ctx2d,
              getTintedSprite(vfx.projOrbGeneric, orb.color),
              pos.x,
              pos.y,
              Math.min(2.0, Math.max(1.3, (orb.itemRadius * 1.15) / 16))
            );
          }
        }
      }
    }
  }
}
