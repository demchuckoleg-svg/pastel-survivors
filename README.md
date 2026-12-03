# Pastel Survivors

Pastel Survivors is a 16x16 pixel-art bullet-heaven roguelite. You can play it Solo Offline, or Online Co-op with up to 4 players. It's live at **https://pastelsurvivors.duckdns.org**.

- **5 heroes:** Mage (CC / AOE), Ranger (Burst), Knight (Tank), Alchemist (Support), Mochi Brawler (Vamp).
- **Abilities:** each hero has 16 class-exclusive sweet abilities and 8 fusion recipes. Every fusion has 2 tactical branches (`SWARM` vs `BOSS` / `TEAM`).
- **Fusion slots:** you can have up to 3 per run. They unlock at Lv 25 / 50 / 75.
- **Bosses:** the first boss arrives at 10:00 in Solo (then one every 5:00), or every 5:00 at Co-op pace: King Mochi → The Twin Macarons → Lady Wisteria → Countess Tiramisu → Aegis. The order then repeats with tougher stats.
- **Artifacts:** a shared pool of 16, chosen from Boss Chests.

## Cake Stack damage scaling

Every hit is built from separate layers. Bonuses inside a layer **add together**, and the layers **multiply** each other. Spreading a build across several systems therefore compounds into arbitrarily large late-game numbers, while each single upgrade stays easy to read.

```
hit = (Recipe + Sugar × sugarRatio)      // 1. ability-level damage + flat Sugar
    × (1 + Σ Sweetness%)                  // 2. generic "% All Damage" pool
    × (1 + max Flavor%[ability flavors])  // 3. Toasty / Frosty / Fizzy / Fruity / Chewy pools
    × Π Cake Tiers                        // 4. Fusions ×1.30 · Golden Spoons ×1.12 · Overcharge ×1.06/★
    × Sweet Streak                        // 5. +1% per 10 recent kills (max +60%)
    × crit tier                           // 6. crit → Double-Dip (crit²) → Triple-Dip (crit³)
    × (1 + Melt%[enemy])                  // 7. party-wide debuff amplification
```

| Layer | Source |
|---|---|
| **Sugar** | +1 per level, elite Sugar Cubes (+2, 45s cooldown), some artifacts. Each ability's *Sugar Ratio* sets how much it gains: slow, heavy hits get up to 200%, rapid fire about 35–55%. |
| **Sweetness %** | Lv 5 / Lv 10 passives, artifacts, fusion branch bonuses, class role modifier. |
| **Flavor %** | Every ability has one flavor. Fusions carry both parts' flavors but use only the **stronger** matching pool, never the sum, so a mono-flavor build keeps its full bonus and mixed fusions can't double-dip. Flavor passives build around a theme. |
| **Cake Tiers** | Each active fusion (×1.30). Each boss kill gives a party-wide **Golden Spoon** (×1.12). **Overcharge** levels on maxed weapons are infinite (×1.06 each) and replace Endless Mastery. |
| **Sweet Streak** | Kill momentum, shown as a HUD pill. |
| **Crit tiers** | Crit chance is uncapped up to 300%. Chance above 100% rolls pink Double-Dip / Triple-Dip crits. |
| **Melt** | Each enemy status (chill/slow, freeze, burn, stun) adds +5%, or +15% with Caramelized Hourglass. Armor shred adds up to +60%. Melt amplifies damage from **all** players. |

Hordes are dense on purpose (lots of low-XP bodies for AoE builds to clear), and they get denser again once the first boss falls. Enemy HP grows quadratically through 30 minutes (×5.5 at 10m, ×14 at 20m, ×26.5 at 30m). After that it grows geometrically (×1.055/min) to race the compounding Cake Tiers in endless play. Bosses use the same curve, sized by the party's average level against the expected level (clamped to 0.6×–1.4×). The Pause / Build menu shows a stat sheet with every damage layer, amplifier and your total damage multiplier.

## Development

```bash
npm ci
npm run dev            # Vite client (Solo Offline works standalone)
npm run dev:server     # build + run the WebSocket co-op server on :3000
```

Required checks before committing:

```bash
npm run typecheck && npm run build && npm run build:server
```

Other tools:

```bash
npm run test:ws                                   # binary protocol + WebSocket integration tests
npm run sim:balance                               # headless balance harness (all heroes, 40 min, god mode)
npm run sim:balance -- --heroes ranger,knight --minutes 60 --mode mortal --seed 7
```

During any run, **Pause → DOWNLOAD RUN CSV** (also on the run-end screen) saves a balance log: one row every 10 seconds (level, kills/min, DPS, damage taken, every Cake Stack layer, enemy HP scale, top damage source) plus a damage-by-source table. The `balance-csv` skill in `.claude/skills/` explains how to read it.

The balance harness runs the real `GameSimulation` with a simple kiting, gem-collecting bot. For each hero it prints level, kills/min, DPS, average and max hit, Cake Stack layers, fusion timings and boss kill times. The bot plays far worse than a human, so compare runs before and after a change rather than reading the absolute numbers.

## Layout

- `src/shared/`: headless simulation (`sim/`), data tables (`data/`, including `cakeStack.ts`), the binary protocol (`protocol.ts`) and big-number helpers (`bigNumber.ts`).
- `src/server/`: the authoritative 20 Hz WebSocket room server, plus the test and balance harnesses.
- `src/client/`: the Canvas renderer, HUD / UI, audio, input and net client.

See [`AGENTS.md`](AGENTS.md) for the detailed repository map, invariants and contributor rules.

Pushing to `main` builds and deploys the client and server to the production VPS (`.github/workflows/deploy.yml`).
