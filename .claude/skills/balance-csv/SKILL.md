---
name: balance-csv
description: Analyse a Pastel Survivors run-telemetry CSV (the "Download run CSV" export from the pause menu or run-end screen) to find balance problems — power spikes, dead zones, dominant abilities/fusions, boss melt or walls — and propose measured fixes. Use when the user shares or mentions a pastel-run-*.csv file or asks whether a run/build was balanced.
---

# Balance CSV analysis (Pastel Survivors)

The client records one row every **10 s** of run time plus a per-source damage table
(`src/client/engine/runTelemetry.ts`). Use it to turn "it felt too easy at 16 min" into numbers,
then confirm any fix with `npm run sim:balance` (see AGENTS.md §3).

## File format

```
# key,value            ← metadata: telemetry_version, source (player/sim), tag, mode (solo/coop), hero, players,
                         run_sec, final_level, kills, bosses_defeated, total_damage, total_damage_taken,
                         taken_contact / taken_ranged / taken_boss (solo), total_heal
[timeline]              ← one row per 10 s window
t_sec,level,kills_total,kpm,alive,boss_alive,bosses_defeated,dmg_window,dps,hits,avg_hit,max_hit,
dmg_taken_window,hp,max_hp,sugar,sweetness_mult,cake_tier_mult,fusions,spoons,streak_pct,
crit_pct,crit_mult,total_mult,enemy_hp_mult,dps_per_enemy_hp,top_source,top_source_share,
heal_window,hearts_got,magnets_got,chests_got,gems_got,hearts_screen,magnets_screen,gems_screen,
hearts_screen_max,magnets_screen_max,move_speed,still_pct,near_enemy_pct,crowd_300,nearest_enemy,
hp_full_pct,picks,taken_contact,taken_ranged,taken_boss,elites_alive,elite_kills
[damage_by_source]      ← whole run, sorted by damage
source_id,name,total_damage,share_pct,hits,crit_pct,avg_hit,max_hit
[damage_taken_by_enemy] ← enemy,source(contact/ranged/boss),total_taken,share_pct,hits,avg_hit
[kills_by_type]         ← enemy,kills ("golem (elite)" etc.)
[elites]                ← minute,enemy,spawned,killed,life_med_sec,life_max_sec,max_hp,hp_over_curve,
                          player_dps_at_spawn,hp_over_dps_sec
[bosses]                ← boss,spawn_sec,end_sec,fight_sec,killed,max_hp,hp_over_curve,level,
                          player_dps_at_spawn,hp_over_dps_sec
[picks]                 ← t_sec,level,kind,id,branch,next_level,offered,fusion_offered,fusion_wait_sec
```

Files from before telemetry v2 have only `[timeline]` (first 28 columns) and `[damage_by_source]`.
"Screen" counts use a fixed 1280×720 box around the hero (not the device viewport). Fusion damage is
split between the fusion id (`eclipse_singularity`) and its branch id (`eclipse_singularity_a`):
pool them when judging dominance.

To see where the sim bot plays differently from a person, write bot runs in the same format and
compare: `npm run sim:suite -- --heroes mage --minutes 17 --csv-dir sim-out/csv` (add
`--fusions eclipse_singularity_a` to force a build), then
`node scripts/telemetry-compare.mjs --player <your csvs> --sim sim-out/csv --out report.md`.

Parse it by splitting on the blank line / `[section]` headers; skip `#` lines for the tables.
Example (Python, run with `-I`):

```python
import csv, io, sys
text = open(sys.argv[1], encoding='utf-8').read()
meta = dict(l[2:].split(',', 1) for l in text.splitlines() if l.startswith('# ') and ',' in l)
sections, cur = {}, None
for line in text.splitlines():
    if line.startswith('['): cur = line.strip('[]'); sections[cur] = []
    elif cur and line.strip(): sections[cur].append(line)
timeline = list(csv.DictReader(io.StringIO('\n'.join(sections['timeline']))))
sources  = list(csv.DictReader(io.StringIO('\n'.join(sections['damage_by_source']))))
```

Column notes:
- `dps`, `kpm`, `avg_hit`, `max_hit`, `dmg_taken_window` cover only that 10 s window — smooth over
  3–6 rows (30–60 s) before judging trends; single windows are noisy (boss phases, hordes).
- `total_mult` = Sweetness × Cake Tiers × (1 + Streak). Crit is listed separately (`crit_pct`, `crit_mult`).
- `enemy_hp_mult` = `enemyHpMultiplier(t)` from `src/shared/data/enemies.ts` (regular-enemy HP scale).
- **`dps_per_enemy_hp`** = dps / enemy_hp_mult — the key "power vs. world" ratio. Flat ≈ the curve keeps
  pace; rising steeply ≈ the player is outscaling (game gets easier); falling ≈ a wall.
- `top_source` / `top_source_share` — the window's main damage dealer (ability id or fusion branch id
  such as `smart_bullets_a`; `burn` = DoT ticks; `trail` = ground trails).
- Co-op files: damage is own hits only, by ability/fusion id like solo; hits from sources outside the
  ability list (burn, artifacts) are pooled as `coop_other`. Older co-op files (protocol v3) put
  everything under `coop_unknown`. `dmg_taken_window` is derived from HP drops. Bosses come every 5 min instead of 10.

## What to look for

1. **Power curve** — plot/tabulate `dps_per_enemy_hp` per minute. Healthy: roughly flat or a gentle
   rise with steps at fusions (Lv 25/50/75) and boss kills (Golden Spoon ×1.12). A 3×+ rise over a few
   minutes with no matching fusion/boss step = runaway scaling; find which `top_source` appears there.
2. **Clear speed / pressure** — `kpm` vs `alive`. `alive` staying low while `kpm` is high means the
   screen is being wiped (too easy). `alive` climbing steadily = the player is losing the horde.
   Note the post-first-boss horde surge (spawns ×2.5, XP ×0.4) after `bosses_defeated` turns 1.
3. **Danger** — `dmg_taken_window` / `max_hp`. Near zero for many minutes = no threat. Spikes that
   exceed ~50% of `max_hp` in one window = burst deaths (check `boss_alive`).
4. **Boss timing** — count rows where `boss_alive=1` for each boss (`bosses_defeated` increments when it
   dies). Solo design target: roughly 30–90 s per boss. Under ~10 s = boss melts; over ~3 min = wall.
5. **Source dominance** — in `damage_by_source`, one source >60–70% of total in a multi-ability build
   means it's overtuned (or the rest are weak). Compare `avg_hit` × hits to judge whether it is per-hit
   power or volume (homing/multi-hit). Check whether its share jumps when it becomes a fusion branch.
6. **Leveling** — level vs `t_sec`. Reference (bot, solo): Lv ~25 at 8–10 min, ~50 at 15–20 min,
   ~75 at 30–40 min. Fusion slots unlock at Lv 25/50/75.

## Where fixes go (keep Cake Stack layering intact)

- One ability/fusion branch too strong → its numbers in `src/shared/data/abilities.ts` /
  `src/shared/evolutions.ts`, or per-branch constants in `src/shared/sim/abilityRunner.ts`
  (e.g. `GUMMY_SWARM_BOSS_DAMAGE_MULT`, `GUMMY_SWARM_RETARGET_DECAY`).
- Whole game too easy/hard in a time band → `enemyHpMultiplier` / spawn tables in
  `src/shared/data/enemies.ts`. Bosses follow the same curve (`getBossScaledHp`, `BOSS_HP_CURVE_SCALE`).
- Never add a new multiplier outside its layer (AGENTS.md §4, Cake Stack).
- Always measure: `npm run sim:balance -- --heroes <hero> --minutes 40` before and after, and compare
  relative shifts in kills/min, level and fusion timings, and boss kill times.

## Report format

Give the user: a short verdict (balanced / too easy from X min / wall at Y min), 3–5 key numbers
with the minute they happen, the dominant source(s), and concrete proposed changes with expected effect.
