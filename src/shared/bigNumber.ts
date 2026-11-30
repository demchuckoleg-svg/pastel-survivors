// ============================================================================
// BIG NUMBER HELPERS (Cake Stack late-game damage)
// ============================================================================
//
// Pure, dependency-free helpers shared by the binary protocol (compact u16
// damage-number encoding) and the client HUD (readable K / M / B / T / aa
// suffix formatting). Simulation math itself stays in plain JS doubles.

const MANTISSA_BITS = 12;
const MANTISSA_MAX = (1 << MANTISSA_BITS) - 1; // 4095
const EXPONENT_MAX = 15;

/**
 * Packs a non-negative number into 16 bits as a 12-bit mantissa × 10^(4-bit exponent).
 * Values up to 4095 are exact; larger values keep ≥3 significant digits, up to ~4.1e18.
 */
export function encodeBigU16(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  let exponent = 0;
  let mantissa = Math.round(value);
  while (mantissa > MANTISSA_MAX && exponent < EXPONENT_MAX) {
    exponent++;
    mantissa = Math.round(value / Math.pow(10, exponent));
  }
  mantissa = Math.min(MANTISSA_MAX, mantissa);
  return ((exponent & 0x0f) << MANTISSA_BITS) | (mantissa & MANTISSA_MAX);
}

/** Inverse of `encodeBigU16`. */
export function decodeBigU16(packed: number): number {
  const exponent = (packed >> MANTISSA_BITS) & 0x0f;
  const mantissa = packed & MANTISSA_MAX;
  return exponent === 0 ? mantissa : mantissa * Math.pow(10, exponent);
}

const SUFFIXES = ['', 'K', 'M', 'B', 'T'] as const;

/**
 * Formats a number for pastel floating text / HUD:
 * `999` → `999`, `12_345` → `12.3K`, `4_560_000` → `4.56M`, then B / T,
 * and two-letter `aa, ab, …` tiers past trillions for endless runs.
 */
export function formatBig(value: number): string {
  if (!Number.isFinite(value)) return '∞';
  const sign = value < 0 ? '-' : '';
  const v = Math.abs(value);
  if (v < 10_000) return `${sign}${Math.round(v)}`;

  const tier = Math.floor(Math.log10(v) / 3);
  const scaled = v / Math.pow(1000, tier);
  const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  let text = scaled.toFixed(digits);
  // Trim trailing zeros (e.g. `4.50M` → `4.5M`)
  if (text.includes('.')) text = text.replace(/\.?0+$/, '');

  let suffix: string;
  if (tier < SUFFIXES.length) {
    suffix = SUFFIXES[tier];
  } else {
    const idx = tier - SUFFIXES.length; // 0 → aa
    const first = String.fromCharCode(97 + Math.min(25, Math.floor(idx / 26)));
    const second = String.fromCharCode(97 + (idx % 26));
    suffix = first + second;
  }
  return `${sign}${text}${suffix}`;
}

/** Formats a multiplier like `×1.30`, `×12.4`, `×1.2K`. */
export function formatMult(mult: number): string {
  if (mult >= 1000) return `×${formatBig(mult)}`;
  if (mult >= 100) return `×${mult.toFixed(0)}`;
  if (mult >= 10) return `×${mult.toFixed(1)}`;
  return `×${mult.toFixed(2)}`;
}
