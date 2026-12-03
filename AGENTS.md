# AGENTS.md — Pastel Survivors

## 1. Project Overview & Architecture
- **Pastel Survivors** (`https://pastelsurvivors.duckdns.org`) is a 4-player online co-op & Solo Offline survivor-like action game.
- **Authoritative Server (`src/server/`):** 20 Hz fixed-timestep Node.js WebSocket server (`ws`) managing 4-letter rooms, lobbies, reconnects, and binary snapshot/event broadcasts.
- **Shared Simulation & Protocol (`src/shared/`):** Pure headless TypeScript simulation (`GameSimulation`, zero DOM/Canvas/Audio deps) plus compact binary wire protocol (`protocol.ts`).
- **Client (`src/client/`):** HTML5 2D Canvas renderer with 60 Hz snapshot interpolation, local prediction, procedural pixel sprites, Web Audio SFX, and responsive desktop/mobile HUD.

## 2. Repository Map (Where Things Live)
- **`src/shared/heroes/<hero>/`** — Per-hero modules: `abilities.ts` (that hero's 16 ability defs, as a base-10 and a sweet-6 group) and `fusions.ts` (its 8 fusions, as a base-5 and a sweet-3 group), plus `cast.ts` / `fusionCast.ts` (what each ability / fusion does when it fires: maps of `(runner, args) => void`, typed by `sim/castTypes.ts`). `heroes/castRegistry.ts` merges every hero's cast maps into full `Record<AbilityId|SynergyId, …>`s, so a missing id is a compile error. `heroes/builders.ts` holds the shared `passive` / `step` / `buildSynergy` helpers. `data/abilities.ts` and `evolutions.ts` spread these groups in a fixed order: **that order is a wire contract** (protocol ability codes), so new heroes append at the end.
- **`src/shared/evolutions.ts`** — Dedicated branching synergy evolutions module (40 class-exclusive synergies × 2 tactical forks = 80 branches: 8 fusions per hero, Branch A `SWARM` vs Branch B `BOSS` / `TEAM`), re-exported from `src/shared/data/abilities.ts` and `src/shared/data/synergies.ts`.
- **`src/shared/data/`**
  - `abilities.ts` — assembles (from `heroes/*/abilities.ts`) 80 class-exclusive sweet abilities (16 per class × 5 classes, zero overlap, no shared ability pool; `sprinkle_chakram` is Mochi Brawler exclusive), base stats, level scaling, Lv 5/10 passives (re-exports `src/shared/evolutions.ts`).
  - `synergies.ts` — Re-exports branching synergy evolution definitions from `src/shared/evolutions.ts`.
  - `classes.ts` — 5 playable heroes (`mage` CC/AOE, `ranger` BURST, `knight` TANK, `alchemist` SUPPORT, `mochi_brawler` VAMP), role stats, starting abilities, `MAX_FUSION_SLOTS = 3`, `FUSION_UNLOCK_LEVELS = [25, 50, 75]`.
  - `cakeStack.ts` — **Cake Stack layered damage scaling**: Flavor tags (`ABILITY_FLAVORS`, 5 flavors), Sugar Ratios (`getSugarRatio`), Sugar Cube / Golden Spoon / Fusion Tier / Overcharge / Sweet Streak / Double-Dip / Melt constants & helpers, `bakeCakeStackIntoStats`.
  - `enemies.ts` — Regular enemies (`slime`, `golem`, `wisp`), boss adds (`minislime`), colorful periodic horde enemies (`jellybean`), bosses (`BOSSES` + `BOSS_ORDER`), XP curve (`xpNeeded`), enemy HP curve (`enemyHpMultiplier`, t in minutes: `1 + 0.25t + 0.02t²` → ×5.5 at 10m, ×14 at 20m, ×26.5 at 30m, then ×1.055/min), base horde density (`spawnDensityMult`: ×1.0 → ×2.5 by minute 8 on waves / swarm packs / candy hordes; `densityXpMult` = 1 / density XP each, stochastic XP rounding in `spawnEnemy`), post-first-boss surge on top (`POST_FIRST_BOSS_SPAWN_MULT` ×1.6 spawns / `POST_FIRST_BOSS_XP_MULT` ×1/1.6 XP), `expectedPartyLevel`, wave/co-op scaling tables.
  - `scaling.ts` — Hero % Max HP per level (`HP_PER_LEVEL_PCT`, smaller for Knight / Mochi Brawler) and faster HP growth for elite-flagged enemies (`fatEnemyHpMult`). Bosses do not grow HP mid-fight (a one-shot build is allowed to one-shot).
  - `waves.ts` — Spawn director themes: mixed horde (`MIXED_WEIGHTS`: slimes + golems + ~5% wisps from 3:00; wisps mostly in the ranged wave, ~8% in elite and siege) and, from 5:00, 60 s themed waves every ~110 s (`elite` golems, `swarm` jellybeans, `ranged` wisps at 1.5x pick weight, plus three that punish standing still: `stampede` charging lanes, `shower` sprinkle meteors on each hero's spot, `siege` closing golem rings), never during a boss. Lanes / meteors / rings run in `GameSimulation.updateThemedWaveEvents`; meteors go to co-op as `meteor_mark` `BossHazard` events and render in solo from `getWaveHazards()`. `WAVE_THEME_IDS` order is a wire contract (snapshot header bits 5-7). Client telegraph: `client/engine/waveBanner.ts`.
  - `drops.ts` — Magnet / heart drop chances, thinned after minute 8.
  - `artifacts.ts` — Unified 19-Artifact shared pool (`SHARED_ARTIFACTS`, no class/boss restrictions) + `ascended_relic` (Ascended Feast) fallback. Some artifacts also grant Sugar / Flavor % (one per flavor: Torch Toasty, Snow Globe Frosty, Lemon Fizzy, Jam Jar Fruity, Taffy Anchor Chewy); Caramelized Hourglass raises party Melt.
  - `palette.ts`, `types.ts` — Shared pastel palette and core data types.
- **`src/shared/sim/`**
  - `simulation.ts` — Core `GameSimulation` loop, waves, periodic Sugar Jellybean Candy Hordes, XP/level-ups, revives, magnet, `damageEnemy` (Cake Stack layers 5–7: Sweet Streak, crit tiers, Melt; contact-damage resist, flat DR, Knight Wafer Aegis shield/shockwave, Mochi Brawler Berry Lifesteal & kill-heal orbs, Alchemist squad revive boost), Golden Spoons on boss kills, Sugar Cubes on elite kills, Overcharge picks, `UPGRADE_INVULN_SEC`.
  - `abilityRunner.ts` — Per-player weapon/ability execution core (~800 lines): state, cooldown loop, precomputed cast args, dispatch to `heroes/castRegistry.ts`, Branch A/B stamping in `executeSynergy`. Entity updaters live in `sim/entities/{projectiles,beams,orbits,melee,placed,ground}.ts` as free functions over the runner; shared tuning constants in `sim/abilityConstants.ts`. Overall: (bakes Cake Stack layers 1, 3 & Overcharge into each cast's `stats.damage`), viewport-capped ranged projectiles (~900 px with long-range falloff), forward-protruding melee arcs, Kaleidoscope Sugar Beam multi-ray sweeps, zones, turrets, projectile replication. Sets `currentSourceId` (ability / branch id) before every cast and entity update so `DamageDealt.sourceId` attributes each hit for telemetry. Per-branch tuning constants live at the top (e.g. Gummy Swarm Volley `GUMMY_SWARM_BOSS_DAMAGE_MULT` ×0.6 vs bosses/elites and `GUMMY_SWARM_RETARGET_DECAY` ×0.75 per hop). Screen-sized blasts (Caramel Meteor, Brain-Freeze Blizzard, Cataclysm, Snow Cone Shatter) use `bigAoeAreaMult` (`abilities.ts`): full % Area up to ×1.15, 35% beyond, capped ×1.4.
  - `bossAI.ts` — Boss state machine (`chase`/`telegraph`/`execute`/`recover`), attacks, hazards, `getBossScaledHp` (enemy HP curve × `BOSS_HP_CURVE_SCALE` × party-level factor 0.6–1.4 × cycle bonus).
  - `progression.ts` — `buildComputedStats` (Sugar, Sweetness, Flavor pools, Cake Tiers → `damageMult`), 3-fusion-slot gating (`FUSION_UNLOCK_LEVELS`), level-up/synergy/artifact choice rolling, Overcharge cards (`buildOverchargeChoices`), Endless Mastery fallback.
  - `events.ts`, `types.ts`, `spatialHash.ts`, `math.ts`, `rng.ts` — Typed `SimEvent`s (including `VampOrb`), entity/snapshot types, spatial hash, PRNG.
- **`src/shared/protocol.ts`** — Binary frame opcodes, `WireSnapshot` (30-byte header with u32 personal XP, 15-byte player records incl. Cake Stack `sugar` u16 + `streakPct` u8) & `BinaryCombatEvent` encoders/decoders (including `VampOrb`, `jellybean`, u16 ability/synergy/branch codes (protocol v3; order pinned by a `test:ws` hash, append-only), and big-number `DamageNumber` amounts with a `DOUBLE_DIP` flag), JSON lobby/control message types (including fusion slot sync, `overcharge` upgrades & 5-hero IDs).
- **`src/shared/bigNumber.ts`** — `encodeBigU16`/`decodeBigU16` (12-bit mantissa × 10^4-bit exponent, ≥3 significant digits up to ~4e18) and `formatBig`/`formatMult` (K / M / B / T / aa… suffixes) for late-game damage numbers.
- **`src/server/`**
  - `gameRoom.ts` — Authoritative 20 Hz room loop, binary snapshot/event serialization, input/upgrade handling, reconnect grace.
  - `roomManager.ts`, `server.ts`, `index.ts` — Room lifecycle, HTTP `/health`, WebSocket server entrypoint.
  - `coopRoom.ts` — Lightweight room wrapper used by headless simulation tests.
  - `sim-balance.ts` — Headless Solo balance harness (`npm run sim:balance`): bot-driven runs per hero reporting level, kills/min, DPS, avg/max hit, Cake Stack layers, fusion timings & boss kill times.
  - `sim-suite.ts` + `scripts/sim-suite.mjs` — Multi-seed balance suite (`npm run sim:suite`, 5 heroes × 5 seeds × 43 min in parallel; `--compare before.json after.json` for a diff). Default `revive` mode keeps HP real (hearts, lifesteal, regen count) and stands the bot back up on knockout, reporting deaths, HP low points, time under 30% HP, hurt/shield/heal %HP/s, hearts used/wasted, boss fight seconds vs the 45–60 s target, DPS curve and top damage-source share. `simBot.ts` is the bot both harnesses share.
  - `test-ws-integration.ts` (`npm run test:ws`) — Binary protocol round-trip + live WebSocket tests. `test-coop.ts` (`npm run test:server`) is currently stale and hangs after its first suite; don't rely on it.
- **`src/client/`**
  - `engine/game.ts` — `GameEngine` (~1,300 lines): state, public API for the UI, Solo & Co-op loops, camera. Split out as free functions over the engine: `engine/coopSync.ts` (server messages → engine, co-op update), `engine/simEvents.ts` (solo sim events → sounds/particles/UI), `engine/effects.ts` (hit bursts, decals, trails, particles, floating numbers), `engine/render/{soloRender,coopRender,worldRender}.ts` (explicit 6-layer Canvas Z-order lives in `renderSolo` / `renderCoop`), `engine/gameConstants.ts`.
  - `engine/runTelemetry.ts` — `RunTelemetry`: client-side balance log (one row per 10 s + damage-by-source table, solo sources from `DamageDealt.sourceId`, co-op own hits pooled as `coop_unknown`, co-op damage taken from HP drops) exported as CSV via the pause menu / run-end **DOWNLOAD RUN CSV** button. Analyse exports with the `.claude/skills/balance-csv/SKILL.md` skill.
  - `engine/coopVfx.ts` — Co-op client VFX (`CoopVfxSystem`): teammate ability/projectile rendering (`Full`/`Dimmed`/`Off`), boss hazards/projectiles.
  - `engine/renderer/abilityRenderer.ts` — Solo Canvas renderer for player zones, projectiles/beams, companions, orbitals.
  - `engine/renderer/bossRenderer.ts` — Boss telegraphs, AoE rings, beams, and tether rendering (shared by Solo & Co-op).
  - `ui/uiManager.ts` (router + public `handle*` hooks), `ui/views/{menuViews,coopViews,heroSelect}.ts`, `ui/hud.ts`, `ui/modals/{levelUp,pause,runEnd}.ts`, `ui/uiHelpers.ts`, `styles/*.css` (imported in order from `main.ts`; later files override earlier ones) — Main menu, 5-hero select, lobby, HUD (3-slot fusion bar, Overcharge ★ badges, flavor pips, Golden Spoon counter, Sweet Streak pill), flavor chips on level-up cards / live strip / fusion recipes / ability details, live co-op upgrade strip, pause/build menu (Magic-Survival-style **stat sheet**: Damage — Sugar, Damage Increase, Damage Amp (fusions / spoons / streak), crit, boss, Melt, Total Multiplier, flavors — plus Offense / Defense / Utility), How to Play, mobile controls.
  - `netClient.ts` — WebSocket client, binary decoding, 60 Hz interpolation, input streaming.
  - `art/spriteCache.ts`, `art/heroSprites.ts`, `art/vfxSprites.ts`, `art/sprites.ts` (bakery; pixel matrices for bosses, mobs, pickups, projectiles, ground and icons live in `art/data/*.ts`) — Offscreen pixel-art sprite cache (`mirrorHorizontal()`, pure-white hit-flash cache, ground shadows), 32x32 4-frame heroes & 3-frame bosses, 16x16 pastel-variant mobs (including 6-color Sugar Jellybeans) & VFX/HUD sprites (tornado, fist orbitals, vamp orbs).
  - `engine/input.ts`, `engine/audio.ts`, `engine/storage.ts` — Keyboard/mouse/pixel touch joystick, Web Audio, `localStorage` settings.
- **`.github/workflows/deploy.yml`** — CI/CD pipeline deploying client + server on push to `main`.

## 3. Token-Saving & Scoping Rules for Agents
- **Never read unrelated directories:**
  - Balance/stat tweaks → inspect only `src/shared/data/` and `src/shared/sim/` (plus `src/server/sim-balance.ts` to measure).
  - Rendering/UI tweaks → inspect only `src/client/`.
  - Only touch `src/shared/protocol.ts` and `src/server/` when network state or events change.
- **Avoid full-file rewrites on large files:** `simulation.ts`, `protocol.ts`, and `coopVfx.ts` are multi-thousand-line files — always make targeted, contiguous edits.
- **Verification:** Verify changes with `npm run typecheck` (root + shared + server tsconfigs), `npm run build`, and `npm run build:server`. Run `npm run test:ws` when touching `protocol.ts` / `src/server/`. Don't build ad-hoc integration test loops.
- **Balance changes must be measured:** For any change to damage, HP, XP, spawn or boss curves, run `npm run sim:balance` (optionally `-- --heroes … --minutes 60 --mode mortal`) before and after, and compare kills/min, level timings, fusion timings and boss kill times. For changes to HP, healing or boss HP, also run `npm run sim:suite` on both sides and `--compare` them: single seeds are noisy. The bot is weak, so compare relative shifts rather than absolute numbers. Runs are reproducible: the same `--seed` gives identical output, so a pure refactor must leave the harness output byte-for-byte unchanged. Never call `Math.random()` in `src/shared/sim/`; use the sim's seeded `rng` (passed into `AbilityRunner` and `BossAIManager`).

## 4. Adding a Hero (shared side)
1. `src/shared/heroes/<hero>/`: `abilities.ts`, `fusions.ts`, `cast.ts`, `fusionCast.ts` (copy an existing hero's layout).
2. Spread the new groups at the **end** of `ABILITIES` (`data/abilities.ts`) and `SYNERGIES` (`evolutions.ts`), and add the cast maps to `heroes/castRegistry.ts`.
3. Append the new ability, fusion and branch ids to the **end** of `ABILITY_AND_SYNERGY_IDS` in `protocol.ts` (never insert; `test:ws` fails if an id is missing or the original 200 moved), add the hero to `HERO_IDS` and `classes.ts`, and add `ABILITY_FLAVORS` entries.
4. `npm run typecheck` lists anything still missing (casts, flavors, i18n records).

## 5. Critical Gameplay & Technical Invariants
- **Solo + Co-op Parity:** Changes in `src/shared/` must keep Solo Offline mode working identically alongside Online Co-op.
- **Protocol Sync:** Any new packet, event, flag, or field in `src/shared/protocol.ts` must be encoded/decoded symmetrically in both `src/server/` and `src/client/`.
- **3-Slot Fusion Cap & Per-Hero 16-Ability Pool:**
  - Each player is capped at **3 active Fusions/Synergies per run**, unlocking at **Level 25 (Slot 1), Level 50 (Slot 2), and Level 75 (Slot 3)** (`FUSION_UNLOCK_LEVELS`). Fusing moves the pair into a dedicated Fusion slot, freeing 2 ability slots.
  - Each class has its own **16 class-exclusive sweet abilities** (zero overlap, no shared ability pool; yielding 8 unique fusion paths per hero, each with 2 tactical branches). Remaining maxed weapons/passives after 3 fusions stay active as supporting gear and can be **Overcharged** forever (×1.06 per ★). Endless Mastery cards are only a fallback when nothing can be upgraded or overcharged.
- **Cake Stack Damage Layering (`src/shared/data/cakeStack.ts`):**
  - `hit = (Recipe + Sugar × sugarRatio) × (1 + Σ Sweetness%) × (1 + max Flavor% of the weapon's flavors) × Π Cake Tiers × Sweet Streak × crit tier × (1 + Melt) × situational`. Bonuses **add within** a layer and layers **multiply**. Never fold a new damage source into the wrong layer: player-chosen stat picks go in additive pools (Sweetness `damageMult` or a Flavor `*Damage` key); only system milestones (fusions, boss kills, Overcharge) are multiplicative Cake Tiers.
  - Layers 1, 3 & Overcharge are baked into per-cast `stats.damage` in `AbilityRunner.update`. Layers 2 & 4 live in `ComputedPlayerStats.damageMult` (`sweetnessMult × cakeTierMult`). Layers 5–7 resolve per hit in `GameSimulation.damageEnemy`.
  - Heals, shields and shred strength derived from ability damage must use `stats.recipeDamage ?? stats.damage`, never the Cake-Stack-inflated `stats.damage`.
  - There are no hidden baseline penalties: `damageMult` starts at 1.0 and `cooldownMult` at 1.0. Crit chance is capped at 300% (`MAX_CRIT_CHANCE`); chance above 100% rolls Double-Dip / Triple-Dip tiers.
  - Every new ability needs an `ABILITY_FLAVORS` entry (the typed `Record` enforces this). Golden Spoons are party-wide (`PlayerState.goldenSpoons` mirrors bosses defeated). Sugar Cubes are per-player with `SUGAR_CUBE_COOLDOWN_SEC`.
  - Damage numbers can exceed 65,535: always send them through `encodeBigU16`/`decodeBigU16` and display them with `formatBig`.
- **Ranged vs. Melee Balance & 5 Class Roles:**
  - Standard ranged projectiles cap at ~900 px travel distance with up to `-20%` long-range damage falloff; Knight features wide arcs, Mochi Brawler features narrower forward-protruding punches and chance-based vampirism/zipping kill-heal orbs, and both frontline classes have baseline contact-damage resistance.
  - Roles: **Knight (`TANK`)**, **Mage (`CC / AOE`)**, **Ranger (`BURST`)**, **Alchemist (`SUPPORT`)**, **Mochi Brawler (`VAMP`)**.
- **Co-op Mechanics:**
  - Asynchronous personal level-ups (never pause other players in co-op; queue overflow choices).
  - Bosses arrive at 10:00 then every 5:00 in Solo (`BOSS_FOLLOWUP_INTERVAL_MIN`), and every 5:00 at Co-op pace (`BOSS_ORDER`: King Mochi → Twin Macarons → Lady Wisteria → Countess Tiramisu → Aegis, +25% HP per full cycle). `BossDef.spawnMinute` is descriptive only.
  - Co-op clients rebuild their own `ComputedPlayerStats` from `UpgradeApplied` messages + snapshot `level` / `sugar` / `streakPct` / `bossesDefeated` (`GameEngine.getCakeStackView`). Keep that path in sync when adding stat sources.
  - `2.0s` post-level-up/evolution invulnerability (`invulnTimer = Math.max(invulnTimer, 2.0)`) in both Solo and Co-op with visible shield/shimmer cue.
  - Finite Magnet radius (~700 px) awarding personal XP in Co-op; full-map magnet in Solo Offline.
  - Full teammate projectile visibility (`Teammate Effects: Full / Dimmed / Off`, default `Full`), teammate damage numbers suppressed on client.
  - **Strict 6-Layer Canvas Z-Order (bottom → top):** (1) Ground & pickups, (2) Player ground zones/auras, (3) Player projectiles/beams/hit particles, (4) Regular enemies, companions, players, orbitals, (5) Bosses, boss telegraphs/AoE rings, and ALL enemy/boss projectiles (always above player spam), (6) Health bars, revive rings, floating numbers, HUD overlays.

## 6. Build & Deployment
- **Required checks before commit:**
  ```bash
  npm run typecheck && npm run build && npm run build:server
  ```
  Produces `dist/` (single-file static client via Vite) and `dist-server/index.js` (standalone `esbuild` Node 22 bundle).
- **Auto-Deploy:** Pushing to `main` triggers `.github/workflows/deploy.yml`, which `rsync`s artifacts to `/opt/pastel-survivors/` and restarts the `systemd` service `pastel-game` on port `3000` behind Caddy reverse proxy (automatic TLS).
