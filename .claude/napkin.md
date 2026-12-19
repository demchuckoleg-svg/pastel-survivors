# Napkin — Pastel Survivors

Curated runbook, not a log. Keep each section to the top 10 items.

## Verification
- Required before any commit: `npm run typecheck && npm run build && npm run build:server` (see AGENTS.md).
- `npm run test:server` is stale and hangs; use `npm run test:ws` for protocol/server changes.
- Balance changes: measure with `npm run sim:balance` / `npm run sim:suite --compare`, never by feel.

## Browser playtesting (Playwright)
- Serve the build: `npm run build && npx vite preview --port 4174`.
- Start a solo run: `[data-menu-nav="class_select"]` → `[data-select-hero=X]` → `[data-start-hero=X]`.
- Level-up cards: `[data-levelup-idx]:visible, [data-artifact-idx]:visible` (hidden copies exist; filter `:visible`).
- HUD: `[data-hud-timer]`, `[data-hud-lv]`, `[data-hud-kills]`, `[data-hud-hp-num]`, `[data-hud-boss-name]`.
- Debug (solo only): Ctrl+Shift+D, Escape, then the Options tab `[data-pause-tab="options"]` shows `[data-debug-boss=…]` and `[data-debug-levels="5"]`.
- Touch joystick: CDP `Input.dispatchTouchEvent` on the canvas works; a small orbit (±50 px) keeps the hero nearly in place and gets it killed in ~20 s. Kite with long straight drags or WASD instead.
- Background tab: rAF stops, so test the handler by overriding `document.hidden` and dispatching `visibilitychange`.

## Guardrails
- Pushing to `main` deploys to production. Work on a branch and ask before merging.
- No `Math.random()` in `src/shared/sim/`; keep Solo/Co-op parity.
