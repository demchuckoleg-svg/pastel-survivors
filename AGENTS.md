# AGENTS.md — Pastel Survivors

## 1. Project Overview & Architecture
- **Pastel Survivors** (`https://pastelsurvivors.duckdns.org`) is a 4-player online co-op & Solo Offline survivor-like action game.
- **Authoritative Server (`src/server/`):** 20 Hz fixed-timestep Node.js WebSocket server (`ws`) managing 4-letter rooms, lobbies, reconnects, and binary snapshot/event broadcasts.
- **Shared Simulation & Protocol (`src/shared/`):** Pure headless TypeScript simulation (`GameSimulation`, zero DOM/Canvas/Audio deps) plus compact binary wire protocol (`protocol.ts`).
- **Client (`src/client/`):** HTML5 2D Canvas renderer with 60 Hz snapshot interpolation, local prediction, procedural pixel sprites, Web Audio SFX, and responsive desktop/mobile HUD.

## 2. Repository Map (Where Things Live)
- **`src/shared/evolutions.ts`** — Dedicated branching synergy evolutions module (40 class-exclusive synergies × 2 tactical forks = 80 branches: 8 fusions per hero, Branch A `SWARM` vs Branch B `BOSS` / `TEAM`), re-exported from `src/shared/data/abilities.ts` and `src/shared/data/synergies.ts`.
- **`src/shared/data/`**
  - `abilities.ts` — 80 class-exclusive sweet abilities (16 per class × 5 classes, zero overlap, no shared ability pool; `sprinkle_chakram` is Mochi Brawler exclusive), base stats, level scaling, Lv 5/10 passives (re-exports `src/shared/evolutions.ts`).
  - `synergies.ts` — Re-exports branching synergy evolution definitions from `src/shared/evolutions.ts`.
  - `classes.ts` — 5 playable heroes (`mage` CC/AOE, `ranger` BURST, `knight` TANK, `alchemist` SUPPORT, `mochi_brawler` VAMP), role stats, starting abilities, `MAX_FUSION_SLOTS = 3`, `FUSION_UNLOCK_LEVELS = [12, 24, 36]`.
  - `enemies.ts` — Regular enemies (`slime`, `golem`, `wisp`), boss adds (`minislime`), colorful periodic horde enemies (`jellybean`), bosses (`BOSSES`), XP curve (`xpNeeded`), wave/scaling tables.
  - `artifacts.ts` — Unified 16-Artifact shared pool (`SHARED_ARTIFACTS`, no class/boss restrictions) + `ascended_relic` (Ascended Feast) fallback.
  - `palette.ts`, `types.ts` — Shared pastel palette and core data types.
- **`src/shared/sim/`**
  - `simulation.ts` — Core `GameSimulation` loop, waves, periodic tight-knit 10–15 Sugar Jellybean Candy Hordes, XP/level-ups, revives, magnet, damage (contact-damage resist, flat DR, Knight Wafer Aegis shield/shockwave, Mochi Brawler chance-based Berry Lifesteal & zipping kill-heal orbs, Alchemist squad revive boost), `UPGRADE_INVULN_SEC`.
  - `abilityRunner.ts` — Per-player weapon/ability execution, viewport-capped ranged projectiles (~900 px with long-range falloff), forward-protruding melee arcs, Kaleidoscope Sugar Beam multi-ray sweeps, zones, turrets, projectile replication.
  - `bossAI.ts` — Boss state machine (`chase`/`telegraph`/`execute`/`recover`), attacks, hazards.
  - `progression.ts` — Computed stats, 3-fusion-slot gating (`Lv 12 / 24 / 36`), level-up/synergy/artifact choice rolling, endless mastery cards.
  - `events.ts`, `types.ts`, `spatialHash.ts`, `math.ts`, `rng.ts` — Typed `SimEvent`s (including `VampOrb`), entity/snapshot types, spatial hash, PRNG.
- **`src/shared/protocol.ts`** — Binary frame opcodes, `WireSnapshot` & `BinaryCombatEvent` encoders/decoders (including `VampOrb`, `jellybean`, and 200 uint8 ability/synergy/branch codes), JSON lobby/control message types (including fusion slot sync & 5-hero IDs).
- **`src/server/`**
  - `gameRoom.ts` — Authoritative 20 Hz room loop, binary snapshot/event serialization, input/upgrade handling, reconnect grace.
  - `roomManager.ts`, `server.ts`, `index.ts` — Room lifecycle, HTTP `/health`, WebSocket server entrypoint.
  - `coopRoom.ts` — Lightweight room wrapper used by headless simulation tests.
- **`src/client/`**
  - `engine/game.ts` — `GameEngine`: Solo & Co-op loops, explicit 6-layer Canvas Z-order, particles, zipping Berry Heal Orbs, floating numbers, invuln shield cue.
  - `engine/coopVfx.ts` — Co-op client VFX (`CoopVfxSystem`): teammate ability/projectile rendering (`Full`/`Dimmed`/`Off`), boss hazards/projectiles.
  - `engine/renderer/abilityRenderer.ts` — Solo Canvas renderer for player zones, projectiles/beams, companions, orbitals.
  - `engine/renderer/bossRenderer.ts` — Boss telegraphs, AoE rings, beams, and tether rendering (shared by Solo & Co-op).
  - `ui/uiManager.ts`, `style.css` — Main menu, 5-hero select, lobby, HUD (including 3-slot fusion progress bar), live co-op upgrade strip, pause/build menu, mobile controls.
  - `netClient.ts` — WebSocket client, binary decoding, 60 Hz interpolation, input streaming.
  - `art/spriteCache.ts`, `art/heroSprites.ts`, `art/vfxSprites.ts`, `art/sprites.ts` — Offscreen pixel-art sprite cache (`mirrorHorizontal()`, pure-white hit-flash cache, ground shadows), 32x32 4-frame heroes & 3-frame bosses, 16x16 pastel-variant mobs (including 6-color Sugar Jellybeans) & VFX/HUD sprites (tornado, fist orbitals, vamp orbs).
  - `engine/input.ts`, `engine/audio.ts`, `engine/storage.ts` — Keyboard/mouse/pixel touch joystick, Web Audio, `localStorage` settings.
- **`.github/workflows/deploy.yml`** — CI/CD pipeline deploying client + server on push to `main`.

## 3. Token-Saving & Scoping Rules for Agents
- **Never read unrelated directories:**
  - Balance/stat tweaks → inspect only `src/shared/data/` and `src/shared/sim/`.
  - Rendering/UI tweaks → inspect only `src/client/`.
  - Only touch `src/shared/protocol.ts` and `src/server/` when network state or events change.
- **Avoid full-file rewrites on large files:** `simulation.ts`, `abilityRunner.ts`, `game.ts`, `uiManager.ts`, `protocol.ts`, and `coopVfx.ts` are multi-thousand-line files — always make targeted, contiguous edits.
- **No integration test loops:** Verify changes strictly with `npx tsc --noEmit`, `npm run build`, and `npm run build:server`.

## 4. Critical Gameplay & Technical Invariants
- **Solo + Co-op Parity:** Changes in `src/shared/` must keep Solo Offline mode working identically alongside Online Co-op.
- **Protocol Sync:** Any new packet, event, flag, or field in `src/shared/protocol.ts` must be encoded/decoded symmetrically in both `src/server/` and `src/client/`.
- **3-Slot Fusion Cap & Per-Hero 16-Ability Pool:**
  - Each player is capped at **3 active Fusions/Synergies per run**, unlocking at **Level 12 (Slot 1), Level 24 (Slot 2), and Level 36 (Slot 3)**.
  - Each class has its own **16 class-exclusive sweet abilities** (zero overlap, no shared ability pool; yielding 8 unique fusion paths per hero, each with 2 tactical branches). Remaining maxed weapons/passives after 3 fusions stay active as supporting gear.
- **Ranged vs. Melee Balance & 5 Class Roles:**
  - Standard ranged projectiles cap at ~900 px travel distance with up to `-20%` long-range damage falloff; Knight features wide arcs, Mochi Brawler features narrower forward-protruding punches and chance-based vampirism/zipping kill-heal orbs, and both frontline classes have baseline contact-damage resistance.
  - Roles: **Knight (`TANK`)**, **Mage (`CC / AOE`)**, **Ranger (`BURST`)**, **Alchemist (`SUPPORT`)**, **Mochi Brawler (`VAMP`)**.
- **Co-op Mechanics:**
  - Asynchronous personal level-ups (never pause other players in co-op; queue overflow choices).
  - `2.0s` post-level-up/evolution invulnerability (`invulnTimer = Math.max(invulnTimer, 2.0)`) in both Solo and Co-op with visible shield/shimmer cue.
  - Finite Magnet radius (~700 px) awarding personal XP in Co-op; full-map magnet in Solo Offline.
  - Full teammate projectile visibility (`Teammate Effects: Full / Dimmed / Off`, default `Full`), teammate damage numbers suppressed on client.
  - **Strict 6-Layer Canvas Z-Order (bottom → top):** (1) Ground & pickups, (2) Player ground zones/auras, (3) Player projectiles/beams/hit particles, (4) Regular enemies, companions, players, orbitals, (5) Bosses, boss telegraphs/AoE rings, and ALL enemy/boss projectiles (always above player spam), (6) Health bars, revive rings, floating numbers, HUD overlays.

## 5. Build & Deployment
- **Required checks before commit:**
  ```bash
  npx tsc --noEmit && npm run build && npm run build:server
  ```
  Produces `dist/` (single-file static client via Vite) and `dist-server/index.js` (standalone `esbuild` Node 22 bundle).
- **Auto-Deploy:** Pushing to `main` triggers `.github/workflows/deploy.yml`, which `rsync`s artifacts to `/opt/pastel-survivors/` and restarts the `systemd` service `pastel-game` on port `3000` behind Caddy reverse proxy (automatic TLS).
