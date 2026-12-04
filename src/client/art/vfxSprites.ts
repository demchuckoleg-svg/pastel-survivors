import { PALETTE } from './palette';
import { bakeMatrix, bakeMirrored } from './spriteCache';

/**
 * Unified 16x16 pixel-art VFX, companion, orbital, beam, slash, zone, telegraph,
 * particle, decal, status, and HUD sprite atlas.
 *
 * Symmetrical sprites use compact 8x16 half-grids via `bakeMirrored(..., 8)`.
 * White (`w`) silhouettes are tintable on demand via `getTintedSprite()`.
 */

export interface VfxSpriteAtlas {
  // Companions
  turretBase: HTMLCanvasElement;
  turretArtillery: HTMLCanvasElement;
  turretBarrel: HTMLCanvasElement;
  turretBarrelDual: HTMLCanvasElement;
  totemMint: HTMLCanvasElement;
  totemAegis: HTMLCanvasElement;

  // Orbitals & Special Projectiles
  orbitalFlail: HTMLCanvasElement;
  orbitalBlade: HTMLCanvasElement;
  orbitalGreatsword: HTMLCanvasElement;
  orbitalWard: HTMLCanvasElement;
  orbitalSingularity: HTMLCanvasElement;
  orbitalFist: HTMLCanvasElement;
  vampOrb: HTMLCanvasElement;
  projWindBlade: HTMLCanvasElement;
  projFireTornado: HTMLCanvasElement;
  projDashSlash: HTMLCanvasElement;
  projFirestormHalo: HTMLCanvasElement;
  projOrbGeneric: HTMLCanvasElement;
  earthSpike: HTMLCanvasElement;

  // Beams, Chains, Slashes, Trails
  beamBody: HTMLCanvasElement;
  beamCore: HTMLCanvasElement;
  tetherSegment: HTMLCanvasElement;
  lightningSegment: HTMLCanvasElement;
  chainLink: HTMLCanvasElement;
  trailSegment: HTMLCanvasElement;
  slashArc: HTMLCanvasElement;

  // Ground Zones, Novas, Telegraphs & Shields
  zoneFill: HTMLCanvasElement;
  zoneRingDashed: HTMLCanvasElement;
  zoneRingSolid: HTMLCanvasElement;
  zoneVortex: HTMLCanvasElement;
  novaRing: HTMLCanvasElement;
  telegraphLane: HTMLCanvasElement;
  telegraphChevron: HTMLCanvasElement;
  telegraphCone: HTMLCanvasElement;
  telegraphRotArrow: HTMLCanvasElement;
  shieldBubble: HTMLCanvasElement;
  pickupGlow: HTMLCanvasElement;
  ghostHalo: HTMLCanvasElement;

  // Status Overlays
  statusFrost: HTMLCanvasElement;
  statusStun: HTMLCanvasElement;
  statusTaunt: HTMLCanvasElement;
  statusElite: HTMLCanvasElement;
  statusWindup: HTMLCanvasElement;

  // Particles, Trails & Ground Decals
  particleSpark: HTMLCanvasElement;
  particleDebris: HTMLCanvasElement;
  particlePuff: [HTMLCanvasElement, HTMLCanvasElement];
  particleTrail: [HTMLCanvasElement, HTMLCanvasElement];
  particleRing: HTMLCanvasElement;
  decalScorch: HTMLCanvasElement;
  decalFrosting: HTMLCanvasElement;

  // Canvas HUD & Input Indicators
  pointerArrow: HTMLCanvasElement;
  reviveCross: HTMLCanvasElement;
  upgradeScroll: HTMLCanvasElement;
  reticle: HTMLCanvasElement;
  joystickRing: HTMLCanvasElement;
  joystickKnob: HTMLCanvasElement;

  // High-graphics Mage ability polish
  mageMarshmallow: [HTMLCanvasElement, HTMLCanvasElement];
  mageMarshmallowToast: HTMLCanvasElement;
  mageSnowflake: HTMLCanvasElement;
  mageSparkle: HTMLCanvasElement;
  mageCrack: HTMLCanvasElement;
  mageMacaron: HTMLCanvasElement;
  mageTaffySegment: HTMLCanvasElement;

  // High-graphics Ranger ability polish
  rangerPeppermint: HTMLCanvasElement;
  rangerJawbreaker: HTMLCanvasElement;
  rangerPopcorn: HTMLCanvasElement;
  rangerCandyCane: HTMLCanvasElement;
  rangerBracket: HTMLCanvasElement;
  rangerSprinkle: HTMLCanvasElement;
  rangerGumdrop: HTMLCanvasElement;
  rangerWrappedCandy: HTMLCanvasElement;
  rangerPopsicle: HTMLCanvasElement;
  rangerBrittle: HTMLCanvasElement;

  // High-graphics Knight ability polish
  knightWaffle: HTMLCanvasElement;
  knightChurro: HTMLCanvasElement;
  knightShield: HTMLCanvasElement;
  knightShortbread: HTMLCanvasElement;
  knightFlag: HTMLCanvasElement;

  // High-graphics Alchemist ability polish
  alchemistBee: [HTMLCanvasElement, HTMLCanvasElement];
  alchemistBubble: HTMLCanvasElement;
  alchemistPlus: HTMLCanvasElement;
  alchemistPlusMint: HTMLCanvasElement;
  alchemistStrawberry: HTMLCanvasElement;

  // High-graphics Mochi Brawler ability polish
  mochiBat: [HTMLCanvasElement, HTMLCanvasElement];
  mochiBall: HTMLCanvasElement;
  mochiPearl: HTMLCanvasElement;
  mochiBean: HTMLCanvasElement;
  mochiStar: HTMLCanvasElement;
}

// ============================================================================
// 1. COMPANIONS (16x16)
// ============================================================================

const TURRET_BASE_HALF = [
  '................',
  '................',
  '.....kkk',
  '...kkggg',
  '..kggnng',
  '..kggngg',
  '.kggkggk',
  '.kggkcck',
  '.kggkcck',
  '.kggkggk',
  '..kggGGg',
  '..kGGGGg',
  '...kkGGk',
  '.....kkk',
  '................',
  '................',
].map((r) => r.slice(0, 8));

const TURRET_ARTILLERY_HALF = [
  '................',
  '....kkkk',
  '..kkMMMm',
  '.kMMnnMM',
  '.kMmnnMM',
  'kMMkMMkM',
  'kMMkyykM',
  'kMMkyykM',
  'kMMkMMkM',
  'kMMkMMkM',
  '.kMMMMMM',
  '.kMttttM',
  '..kkttkk',
  '....kkkk',
  '................',
  '................',
].map((r) => r.slice(0, 8));

const TURRET_BARREL = [
  '................',
  '................',
  '................',
  '................',
  '................',
  '......kkkkkkkk..',
  '......kcccccckk.',
  '......kwwwwwwck.',
  '......kCCCCCCck.',
  '......kcccccckk.',
  '......kkkkkkkk..',
  '................',
  '................',
  '................',
  '................',
  '................',
];

const TURRET_BARREL_DUAL = [
  '................',
  '................',
  '................',
  '......kkkkkkkkk.',
  '......kwwwwwwwk.',
  '......kCCCCCCck.',
  '......kkkkkkkkk.',
  '................',
  '................',
  '......kkkkkkkkk.',
  '......kwwwwwwwk.',
  '......kCCCCCCck.',
  '......kkkkkkkkk.',
  '................',
  '................',
  '................',
];

const TOTEM_MINT_HALF = [
  '......kk',
  '.....kYk',
  '...kkYYY',
  '..kYYYYY',
  '..kkkkkk',
  '...kmmwm',
  '...kmnww',
  '...kmmww',
  '...kmmww',
  '...kmnww',
  '...kmmwm',
  '...kMMmM',
  '..kkYYYY',
  '..kYYYYY',
  '...kkkkk',
  '........',
];

const TOTEM_AEGIS_HALF = [
  '......kk',
  '.....kYk',
  '...kkYYY',
  '..kYYYYY',
  '..kkkkkk',
  '...kyywy',
  '...kyzww',
  '...kyyww',
  '...kyyww',
  '...kyzww',
  '...kyywy',
  '...kYYyY',
  '..kkYYYY',
  '..kYYYYY',
  '...kkkkk',
  '........',
];

// ============================================================================
// 2. ORBITALS & SPECIAL PROJECTILES (16x16)
// ============================================================================

const ORBITAL_FLAIL_HALF = [
  '.......k',
  '......kS',
  '....k.kS',
  '...kSkSS',
  '..kkSSSS',
  '...kSwwS',
  'kk.kSwSS',
  'kSSkSSSS',
  'kSSkSSSS',
  'kk.kSSss',
  '...kSsss',
  '..kkssss',
  '...kSkss',
  '....k.ks',
  '......ks',
  '.......k',
];

const ORBITAL_BLADE = [
  '................',
  '................',
  '................',
  '................',
  '........kk......',
  '......kkwwkk....',
  '....kkwwiiwwkk..',
  '..kkbbwwwwwwwwk.',
  '..kkbbwwwwwwwwk.',
  '....kkbbiibbkk..',
  '......kkbbkk....',
  '........kk......',
  '................',
  '................',
  '................',
  '................',
];

const ORBITAL_GREATSWORD = [
  '................',
  '................',
  '..........kk....',
  '........kkwwkk..',
  '......kkwwiiwwk.',
  '....kkbbwwwwwwwk',
  '..kkbbwwwwwwwwww',
  '.kbbwwwwwwwwwwww',
  '.kbbwwwwwwwwwwww',
  '..kkbbiiiiiiwwwk',
  '....kkbbbbbbwwk.',
  '......kkbbbbkk..',
  '........kkbk....',
  '..........kk....',
  '................',
  '................',
];

const ORBITAL_WARD_HALF = [
  '................',
  '................',
  '.....kkk',
  '...kkyzz',
  '..kyzzww',
  '.kyzwwmm',
  '.kyzwmnn',
  '.kyzwmnw',
  '.kyzwmnw',
  '.kyzwmnn',
  '.kyzwwmm',
  '..kyzzyy',
  '...kkyyy',
  '.....kkk',
  '................',
  '................',
].map((r) => r.slice(0, 8));

const ORBITAL_SINGULARITY_HALF = [
  '................',
  '.....kkk',
  '...kkllv',
  '..kllvvL',
  '.klvvLLk',
  '.klvLkkv',
  '.klLkkww',
  '.klLkkww',
  '.klLkkww',
  '.klLkkww',
  '.klvLkkv',
  '.klvvLLk',
  '..kllvvL',
  '...kkllv',
  '.....kkk',
  '................',
].map((r) => r.slice(0, 8));

const ORBITAL_FIST = [
  '................',
  '....kk.kk.kk....',
  '...krrkrrkrrk...',
  '..krwwrwwrwwrk..',
  '..krrrrrrrrrrk..',
  '..krrkrrkrrkrrk.',
  '.kkrrrrrrrrrrrk.',
  '.krrwrrrrrrrrrk.',
  '.krrkrrrrrrrrk..',
  '..kkrrrrrrrrrk..',
  '...kRRRRRRRRk...',
  '...kcccccccck...',
  '...kcwwwwwwck...',
  '...kcccccccck...',
  '....kkkkkkkk....',
  '................',
];

const VAMP_ORB_HALF = [
  '................',
  '................',
  '................',
  '......kk',
  '....kkrr',
  '...krwwr',
  '..krwwrr',
  '..krrrrr',
  '..krrrrR',
  '..krRRRR',
  '...kRRRk',
  '....kkRk',
  '......kk',
  '................',
  '................',
  '................',
].map((r) => r.slice(0, 8));

const PROJ_WIND_BLADE = [
  '................',
  '..kkkkkkkkkkkk..',
  '.kmmwwwwwwwwmmk.',
  '.kmnnmmmmmmnnmk.',
  '..kkmmwwwwmmkk..',
  '...kmmmmmmmmk...',
  '...kmnnwwnnmk...',
  '....kmmmmmmk....',
  '....kmnwwnmk....',
  '.....kmmmmk.....',
  '.....kmnnmk.....',
  '......kmmk......',
  '......kmwk......',
  '.......kk.......',
  '.......kk.......',
  '................',
];

const PROJ_FIRE_TORNADO = [
  '.k.kkkkkkkkkk.k.',
  'kRkrrywwwwyrrkRk',
  'kRrppyyyyyyppRrk',
  '.kRRrppwwpprRRk.',
  '..kRrppyyppRrk..',
  '.k.kRrpyyprRk.k.',
  '...kRppwwppRk...',
  '...kRrpyyprRk...',
  '....kRpyypRk....',
  '....kRrwwrRk....',
  '.....kRppRk.....',
  '.....kRyyRk.....',
  '......kRrk......',
  '......kryk......',
  '.......kk.......',
  '.......kk.......',
];

const PROJ_DASH_SLASH = [
  '................',
  '................',
  '................',
  '.....kkkkkk.....',
  '...kkwwwwwwkk...',
  '..kwwmmmmmmwwk..',
  '.kwmmwwwwwwmmwk.',
  '.kmmwwwwwwwwmmk.',
  '.kmmwwwwwwwwmmk.',
  '.kwmmwwwwwwmmwk.',
  '..kwwmmmmmmwwk..',
  '...kkwwwwwwkk...',
  '.....kkkkkk.....',
  '................',
  '................',
  '................',
];

const PROJ_FIRESTORM_HALO_HALF = [
  '....kkkk',
  '..kkrryy',
  '.krryy..',
  '.kry....',
  'kry.....',
  'kry.....',
  'kry.....',
  'kry.....',
  'kry.....',
  'kry.....',
  'kry.....',
  'kry.....',
  '.kry....',
  '.krryy..',
  '..kkrryy',
  '....kkkk',
];

const PROJ_ORB_GENERIC_HALF = [
  '................',
  '................',
  '.....kkk',
  '...kkwww',
  '..kwwwww',
  '..kwwwww',
  '.kwwwwww',
  '.kwwwwww',
  '.kwwwwww',
  '.kwwwwww',
  '..kwwwww',
  '..kwwwww',
  '...kkwww',
  '.....kkk',
  '................',
  '................',
].map((r) => r.slice(0, 8));

const EARTH_SPIKE_HALF = [
  '.......k',
  '......kw',
  '......kw',
  '.....kww',
  '.....kww',
  '....kwww',
  '....kwww',
  '...kwwww',
  '...kwwww',
  '..kwwwww',
  '..kwwwww',
  '.kwwwwww',
  '.kwwwwww',
  'kwwwwwww',
  'kkkkkkkk',
  '........',
];

// ============================================================================
// 3. BEAMS, CHAINS, SLASHES, TRAILS (16x16)
// ============================================================================

const BEAM_BODY = [
  '................',
  '................',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  '................',
  '................',
];

const BEAM_CORE = [
  '................',
  '................',
  '................',
  '................',
  '................',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  '................',
  '................',
  '................',
  '................',
  '................',
];

const TETHER_SEGMENT = [
  '................',
  'kkkkkkkkkkkkkkkk',
  'mmmmmmcccooooooo',
  'mmmnnncccoooorro',
  'mmnwwwwwwwwwwroo',
  'mmnwwwwwwwwwwroo',
  'mmnwwwwwwwwwwroo',
  'mmnwwwwwwwwwwroo',
  'mmnwwwwwwwwwwroo',
  'mmnwwwwwwwwwwroo',
  'mmnwwwwwwwwwwroo',
  'mmnwwwwwwwwwwroo',
  'mmmnnncccoooorro',
  'mmmmmmcccooooooo',
  'kkkkkkkkkkkkkkkk',
  '................',
];

const LIGHTNING_SEGMENT = [
  '................',
  '................',
  '................',
  '....kkk.........',
  '...kwwwk........',
  '..kwwwwwk...kkk.',
  'kkww...wwkkkwwwk',
  'www.....wwwwww..',
  'kk.......kwww...',
  '..........kwwkk.',
  '...........kwwwk',
  '............kkk.',
  '................',
  '................',
  '................',
  '................',
];

const CHAIN_LINK = [
  '................',
  '................',
  '................',
  '................',
  '................',
  '..kkkkk..kkkkk..',
  '.kScccSkkScccSk.',
  '.kSkkkSwwSkkkSk.',
  '.kSkkkSwwSkkkSk.',
  '.kScccSkkScccSk.',
  '..kkkkk..kkkkk..',
  '................',
  '................',
  '................',
  '................',
  '................',
];

const TRAIL_SEGMENT = [
  '................',
  '................',
  '................',
  '..w..w..w..w..w.',
  '.wwwwwwwwwwwwww.',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  '.wwwwwwwwwwwwww.',
  '..w..w..w..w..w.',
  '................',
  '................',
  '................',
];

const SLASH_ARC = [
  '................',
  '.....kkk........',
  '......kwwk......',
  '.......kwwwk....',
  '........kwwwk...',
  '.........kwwwk..',
  '..........kwwwk.',
  '..........kwwwwk',
  '..........kwwwwk',
  '..........kwwwk.',
  '.........kwwwk..',
  '........kwwwk...',
  '.......kwwwk....',
  '......kwwk......',
  '.....kkk........',
  '................',
];

// ============================================================================
// 4. GROUND ZONES, NOVAS, TELEGRAPHS & SHIELDS (16x16)
// ============================================================================

const ZONE_FILL_HALF = [
  '.....www',
  '...wwwww',
  '..wwwwww',
  '.wwwwwww',
  '.wwwwwww',
  'wwwwwwww',
  'wwwwwwww',
  'wwwwwwww',
  'wwwwwwww',
  'wwwwwwww',
  'wwwwwwww',
  '.wwwwwww',
  '.wwwwwww',
  '..wwwwww',
  '...wwwww',
  '.....www',
];

const ZONE_RING_DASHED_HALF = [
  '.....ww.',
  '...ww...',
  '..w.....',
  '.w......',
  '........',
  'w.......',
  'w.......',
  '........',
  '........',
  'w.......',
  'w.......',
  '........',
  '.w......',
  '..w.....',
  '...ww...',
  '.....ww.',
];

const ZONE_RING_SOLID_HALF = [
  '.....www',
  '...ww...',
  '..w.....',
  '.w......',
  '.w......',
  'w.......',
  'w.......',
  'w.......',
  'w.......',
  'w.......',
  'w.......',
  '.w......',
  '.w......',
  '..w.....',
  '...ww...',
  '.....www',
];

const ZONE_VORTEX = [
  '....wwwwww......',
  '..ww......ww....',
  '.w..........w...',
  'w....wwww....w..',
  'w..ww....w......',
  'w.w.............',
  'w.w.............',
  'w...............',
  '...............w',
  '.............w.w',
  '.............w.w',
  '......w....ww..w',
  '..w....wwww....w',
  '...w..........w.',
  '....ww......ww..',
  '......wwwwww....',
];

const NOVA_RING_HALF = [
  '....wwww',
  '..wwwwww',
  '.www....',
  '.ww.....',
  'ww......',
  'ww......',
  'ww......',
  'ww......',
  'ww......',
  'ww......',
  'ww......',
  'ww......',
  '.ww.....',
  '.www....',
  '..wwwwww',
  '....wwww',
];

const TELEGRAPH_LANE = [
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
];

const TELEGRAPH_CHEVRON = [
  '................',
  '................',
  '....ww..........',
  '.....ww.........',
  '......ww........',
  '.......ww.......',
  '........ww......',
  '.........ww.....',
  '.........ww.....',
  '........ww......',
  '.......ww.......',
  '......ww........',
  '.....ww.........',
  '....ww..........',
  '................',
  '................',
];

const TELEGRAPH_CONE = [
  '................',
  '............wwww',
  '..........wwwwww',
  '........wwwwwwww',
  '......wwwwwwwwww',
  '....wwwwwwwwwwww',
  '..wwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  '..wwwwwwwwwwwwww',
  '....wwwwwwwwwwww',
  '......wwwwwwwwww',
  '........wwwwwwww',
  '..........wwwwww',
  '............wwww',
  '................',
];

const TELEGRAPH_ROT_ARROW = [
  '................',
  '.....kkkkk......',
  '...kkwwwwwkk....',
  '..kwwkkkkkwwk...',
  '.kwwk.....kwwk..',
  '.kwk.......kwwk.',
  '.kwk......kkwwwk',
  '.kk.......kwwwwk',
  '...........kwwk.',
  '............kk..',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
];

const SHIELD_BUBBLE_HALF = [
  '.....ccc',
  '...cciii',
  '..ciww..',
  '.ciw....',
  '.ci.....',
  'ci......',
  'ci......',
  'ci......',
  'ci......',
  'ci......',
  'ci......',
  '.ci.....',
  '.ci.....',
  '..cii...',
  '...cciii',
  '.....ccc',
];

const PICKUP_GLOW_HALF = [
  '.......w',
  '.......w',
  '......ww',
  '...w..ww',
  '....wwww',
  '.....www',
  '..wwwwww',
  'wwwwwwww',
  'wwwwwwww',
  '..wwwwww',
  '.....www',
  '....wwww',
  '...w..ww',
  '......ww',
  '.......w',
  '.......w',
];

const GHOST_HALO_HALF = [
  '.....vvv',
  '...vvwww',
  '..vwwwww',
  '.vwwwwww',
  '.vwwwwww',
  'vwwwwwww',
  'vwwwwwww',
  'vwwwwwww',
  'vwwwwwww',
  'vwwwwwww',
  'vwwwwwww',
  '.vwwwwww',
  '.vwwwwww',
  '..vwwwww',
  '...vvwww',
  '.....vvv',
];

// ============================================================================
// 5. STATUS OVERLAYS (16x16)
// ============================================================================

const STATUS_FROST_HALF = [
  '.......i',
  '....i..i',
  '.....iii',
  '..i...iw',
  '...i.iww',
  '..i.iww.',
  '...iww..',
  'iiiww...',
  'iiiww...',
  '...iww..',
  '..i.iww.',
  '...i.iww',
  '..i...iw',
  '.....iii',
  '....i..i',
  '.......i',
];

const STATUS_STUN_HALF = [
  '................',
  '................',
  '................',
  '......ky',
  '....k.ky',
  '..kkyyk.',
  '.kywyy..',
  '..kky...',
  '........',
  '........',
  '........',
  '........',
  '........',
  '........',
  '........',
  '........',
].map((r) => r.slice(0, 8));

const STATUS_TAUNT_HALF = [
  '................',
  '......kk',
  '.....krr',
  '.....krw',
  '.....krr',
  '.....krr',
  '.....krr',
  '......kr',
  '......kk',
  '........',
  '......kk',
  '.....krr',
  '......kk',
  '........',
  '........',
  '........',
].map((r) => r.slice(0, 8));

const STATUS_ELITE_HALF = [
  '.....yyy',
  '...yy..y',
  '..y.....',
  '.y......',
  '.y......',
  'y.......',
  'y.......',
  'y.......',
  'y.......',
  'y.......',
  'y.......',
  '.y......',
  '.y......',
  '..y.....',
  '...yy...',
  '.....yyy',
];

const STATUS_WINDUP_HALF = [
  '.....www',
  '...ww...',
  '..w.....',
  '.w......',
  '........',
  'w.......',
  'w.......',
  'w.......',
  'w.......',
  'w.......',
  'w.......',
  '........',
  '.w......',
  '..w.....',
  '...ww...',
  '.....www',
];

// ============================================================================
// 6. PARTICLES, TRAILS & GROUND DECALS (16x16)
// ============================================================================

const PARTICLE_SPARK_HALF = [
  '.......w',
  '.......w',
  '......ww',
  '......ww',
  '.....www',
  '....wwww',
  '..wwwwww',
  'wwwwwwww',
  'wwwwwwww',
  '..wwwwww',
  '....wwww',
  '.....www',
  '......ww',
  '......ww',
  '.......w',
  '.......w',
];

const PARTICLE_DEBRIS_HALF = [
  '................',
  '................',
  '................',
  '................',
  '.....kkk',
  '....kwww',
  '...kwwww',
  '...kwwww',
  '...kwwww',
  '...kwwww',
  '....kwww',
  '.....kkk',
  '................',
  '................',
  '................',
  '................',
].map((r) => r.slice(0, 8));

const PARTICLE_PUFF_0_HALF = [
  '................',
  '................',
  '.....www',
  '...wwwww',
  '..wwwwww',
  '.wwwwwww',
  '.wwwwwww',
  'wwwwwwww',
  'wwwwwwww',
  '.wwwwwww',
  '.wwwwwww',
  '..wwwwww',
  '...wwwww',
  '.....www',
  '................',
  '................',
].map((r) => r.slice(0, 8));

const PARTICLE_PUFF_1_HALF = [
  '................',
  '.....w..',
  '...ww.ww',
  '..w..w..',
  '.w......',
  '..w..ww.',
  '....w...',
  '.w......',
  '.w......',
  '....w...',
  '..w..ww.',
  '.w......',
  '..w..w..',
  '...ww.ww',
  '.....w..',
  '................',
].map((r) => r.slice(0, 8));

const PARTICLE_TRAIL_0_HALF = [
  '................',
  '................',
  '................',
  '................',
  '......ww',
  '.....www',
  '....wwww',
  '....wwww',
  '....wwww',
  '....wwww',
  '.....www',
  '......ww',
  '................',
  '................',
  '................',
  '................',
].map((r) => r.slice(0, 8));

const PARTICLE_TRAIL_1_HALF = [
  '................',
  '................',
  '................',
  '................',
  '................',
  '......ww',
  '.....www',
  '.....www',
  '.....www',
  '.....www',
  '......ww',
  '................',
  '................',
  '................',
  '................',
  '................',
].map((r) => r.slice(0, 8));

const DECAL_SCORCH_HALF = [
  '................',
  '.....k..',
  '...kk.kk',
  '..kttttt',
  '.kttdddt',
  '.ktddddd',
  'ktddkkdd',
  'ktdkkkdd',
  'ktdkkkdd',
  'ktddkkdd',
  '.ktddddd',
  '.kttdddt',
  '..kttttt',
  '...kk.kk',
  '.....k..',
  '................',
].map((r) => r.slice(0, 8));

const DECAL_FROSTING_HALF = [
  '................',
  '....ww..',
  '...wwww.',
  '.w.wwwww',
  '..wwwwww',
  '.wwwwwww',
  'wwwwwwww',
  'wwwwwwww',
  'wwwwwwww',
  'wwwwwwww',
  '.wwwwwww',
  '..wwwwww',
  '.w.wwwww',
  '...wwww.',
  '....ww..',
  '................',
].map((r) => r.slice(0, 8));

// ============================================================================
// 7. CANVAS HUD & INPUT INDICATORS (16x16)
// ============================================================================

const POINTER_ARROW = [
  '................',
  '................',
  '....kk..........',
  '....kwwk........',
  '.....kwwwk......',
  '.....kwwwwkk....',
  '......kwwwwwkk..',
  '......kwwwwwwwk.',
  '......kwwwwwwwk.',
  '......kwwwwwkk..',
  '.....kwwwwkk....',
  '.....kwwwk......',
  '....kwwk........',
  '....kk..........',
  '................',
  '................',
];

const REVIVE_CROSS_HALF = [
  '................',
  '.....kkk',
  '...kkccc',
  '..kccccr',
  '.kcccccr',
  '.kcccccr',
  '.kccrrrr',
  '.kccrrrr',
  '.kccrrrr',
  '.kccrrrr',
  '.kcccccr',
  '.kcccccr',
  '..kccccr',
  '...kkccc',
  '.....kkk',
  '................',
].map((r) => r.slice(0, 8));

const UPGRADE_SCROLL_HALF = [
  '................',
  '..kkkkkk',
  '.kyyyyyy',
  '.kyyyyyy',
  '.kcccccc',
  '.kcccccL',
  '.kccccLL',
  '.kcccLLL',
  '.kccLLLL',
  '.kccccLL',
  '.kccccLL',
  '.kccccLL',
  '.kcccccc',
  '..kkkkkk',
  '................',
  '................',
].map((r) => r.slice(0, 8));

const RETICLE_HALF = [
  '.......k',
  '.......l',
  '.....kkl',
  '...kk..l',
  '..k....k',
  '.k......',
  '.k......',
  'klllk...',
  'klllk...',
  '.k......',
  '.k......',
  '..k....k',
  '...kk..l',
  '.....kkl',
  '.......l',
  '.......k',
];

const JOYSTICK_RING_HALF = [
  '....kkkk',
  '..kkcccc',
  '.kcc....',
  '.kc.....',
  'kc......',
  'kc......',
  'kc......',
  'kc......',
  'kc......',
  'kc......',
  'kc......',
  'kc......',
  '.kc.....',
  '.kcc....',
  '..kkcccc',
  '....kkkk',
];

const JOYSTICK_KNOB_HALF = [
  '................',
  '................',
  '.....kkk',
  '...kklll',
  '..kllvvv',
  '..klvvww',
  '.kllvwww',
  '.kllvwww',
  '.kllvwww',
  '.kllvwww',
  '..kllvvl',
  '..kllLLl',
  '...kkLLl',
  '.....kkk',
  '................',
  '................',
].map((r) => r.slice(0, 8));

// ============================================================================
// HIGH-GRAPHICS MAGE ABILITY POLISH SPRITES
// ============================================================================

/** Sugar Bolt: toasted marshmallow facing +x with a flame trailing behind (2 flicker frames). */
const MAGE_MARSHMALLOW_0 = [
  '................',
  '................',
  '................',
  '.....r...kkkkk..',
  '...rrpr.kwwwwwk.',
  '..rppyrkwwwwwcck',
  '.rpyyyykwwwwwcck',
  'rpyywyykcwwwwcck',
  '.rpyyyykcwwwwcck',
  '..rppyrkccccccck',
  '...rrpr.kCCCCCk.',
  '.....r...kkkkk..',
  '................',
  '................',
  '................',
  '................',
];

const MAGE_MARSHMALLOW_1 = [
  '................',
  '................',
  '................',
  '......r..kkkkk..',
  '..rrrpr.kwwwwwk.',
  '.rpppyrkwwwwwcck',
  'rpyyyyykwwwwwcck',
  '.ryywyykcwwwwcck',
  'rpyyyyykcwwwwcck',
  '.rpppyrkccccccck',
  '..rrrpr.kCCCCCk.',
  '......r..kkkkk..',
  '................',
  '................',
  '................',
  '................',
];

/** White mask of the marshmallow body only, tinted brown as it toasts in flight. */
const MAGE_MARSHMALLOW_TOAST_OVERRIDES: Readonly<Record<string, string | null>> = {
  r: null,
  p: null,
  y: null,
  k: null,
  w: '#ffffff',
  c: '#ffffff',
  C: '#ffffff',
};

const MAGE_SNOWFLAKE = [
  '................',
  '.......w........',
  '.....w.w.w......',
  '..w...www...w...',
  '...w...w...w....',
  '....w..w..w.....',
  '.w...w.w.w...w..',
  '.wwwwwwwwwwwww..',
  '.w...w.w.w...w..',
  '....w..w..w.....',
  '...w...w...w....',
  '..w...www...w...',
  '.....w.w.w......',
  '.......w........',
  '................',
  '................',
];

const MAGE_SPARKLE = [
  '................',
  '................',
  '.......w........',
  '.......w........',
  '.......w........',
  '......www.......',
  '.....wwwww......',
  '..wwwwwwwwwww...',
  '.....wwwww......',
  '......www.......',
  '.......w........',
  '.......w........',
  '.......w........',
  '................',
  '................',
  '................',
];

const MAGE_CRACK = [
  '................',
  '......w.........',
  '......w.....w...',
  '.......w...w....',
  '.......w..w.....',
  '..w.....ww......',
  '...ww...w.......',
  '.....wwww.......',
  '........ww...w..',
  '.......w..www...',
  '......w.....w...',
  '.....w......w...',
  '....w........w..',
  '................',
  '................',
  '................',
];

/** Mirage Macaron decoy: lavender shells with a cream filling. */
const MAGE_MACARON_HALF = [
  '................',
  '................',
  '................',
  '.....kkk',
  '...kkvvv',
  '..kvvwwv',
  '..kvvvvv',
  '..klllll',
  '.kcccccc',
  '.kzczczc',
  '..kLLLLL',
  '..klllll',
  '..kvllll',
  '...kkLLL',
  '.....kkk',
  '................',
].map((r) => r.slice(0, 8));

/** Taffy Singularity Link: striped stretchy taffy rope segment. */
const MAGE_TAFFY_SEGMENT = [
  '................',
  '................',
  '................',
  '................',
  'kkkkkkkkkkkkkkkk',
  'llvvwwllllvvwwll',
  'lvvwwllllvvwwlll',
  'vvwwllllvvwwllll',
  'vwwllllvvwwllllv',
  'wwllllvvwwllllvv',
  'kkkkkkkkkkkkkkkk',
  '................',
  '................',
  '................',
  '................',
  '................',
];

// ============================================================================
// HIGH-GRAPHICS RANGER POLISH
// ============================================================================

/** Procedural round candy: `paint` picks a palette char from polar coords; the rim is outlined. */
function discMatrix(size: number, paint: (dx: number, dy: number, r: number, a: number) => string): string[] {
  const rows: string[] = [];
  const c = (size - 1) / 2;
  const R = size / 2;
  for (let y = 0; y < size; y++) {
    let row = '';
    for (let x = 0; x < size; x++) {
      const dx = x - c;
      const dy = y - c;
      const r = Math.hypot(dx, dy);
      if (r > R - 0.15) row += '.';
      else if (r > R - 1.15) row += 'k';
      else row += paint(dx, dy, r, Math.atan2(dy, dx));
    }
    rows.push(row);
  }
  return rows;
}

const RANGER_PEPPERMINT = discMatrix(11, (_dx, _dy, r, a) => {
  if (r < 1.1) return 'w';
  const sector = Math.floor(((a + r * 0.42 + Math.PI * 2) / (Math.PI * 2)) * 6) % 2;
  return sector === 0 ? 'R' : 'w';
});

const RANGER_JAWBREAKER = discMatrix(12, (dx, dy, r) => {
  if (dx < -1 && dy < -1 && r > 2.2 && r < 3.6) return 'w';
  return ['o', 'y', 'm', 'b', 'l'][Math.floor(r / 1.15) % 5];
});

const RANGER_POPCORN = [
  '..kkk.kk..',
  '.kwwwkwwk.',
  'kwwcwwwcwk',
  'kwcwwyywwk',
  '.kwwyYywk.',
  'kwwcwywcwk',
  'kwwwwwwwk.',
  '.kkwwkwwk.',
  '...kk.kk..',
];

const RANGER_CANDY_CANE = Array.from({ length: 16 }, (_, y) => {
  if (y === 0 || y === 15) return '.kkkk.';
  let row = 'k';
  for (let x = 1; x <= 4; x++) row += Math.floor((x + y) / 2) % 2 === 0 ? 'R' : 'w';
  return row + 'k';
});

const RANGER_BRACKET = ['kkkkkk', 'kwwwwk', 'kwkkkk', 'kwk...', 'kwk...', 'kkk...'];

const RANGER_SPRINKLE = ['kkk', 'kwk', 'kwk', 'kwk', 'kwk', 'kkk'];

const RANGER_GUMDROP = [
  '....kkkkkk....',
  '..kkwwwwwwkk..',
  '.kwwwwwwwwwwk.',
  '.kwwwwwwwwwwk.',
  'kwwwwwwwwwwwwk',
  'kwwwwwwwwwwwwk',
  'kwwwwwwwwwwwwk',
  'kkkkkkkkkkkkkk',
];

const RANGER_WRAPPED_CANDY = [
  'kk....kkkk....kk',
  'kzk..kooook..kzk',
  'kzzkkoowoookkzzk',
  'kzzzkowooookzzzk',
  'kzzzkoooooOkzzzk',
  'kzzkkooooOOkkzzk',
  'kzk..kOOOOk..kzk',
  'kk....kkkk....kk',
];

const RANGER_POPSICLE = [
  '.kkkkk.',
  'kiiiiik',
  'kiwbbbk',
  'kiwbbbk',
  'kibbbbk',
  'kibbbBk',
  'kooooOk',
  'kooooOk',
  'kibbbBk',
  'kibbbBk',
  'kbbbBBk',
  '.kkkkk.',
  '..kYk..',
  '..kYk..',
  '..kYk..',
  '..kkk..',
];

const RANGER_BRITTLE = [
  '...kkkk....',
  '..kyyyykk..',
  '.kyPyyyyyk.',
  'kyyyyyPyyyk',
  'kyPyyyyyyYk',
  '.kyyyPyyYk.',
  '..kkyyYYk..',
  '....kkkk...',
];

// ============================================================================
// HIGH-GRAPHICS KNIGHT POLISH
// ============================================================================

/** Waffle block: butter squares with darker grid lines. */
const KNIGHT_WAFFLE = Array.from({ length: 12 }, (_, y) => {
  if (y === 0 || y === 11) return 'kkkkkkkkkkkk';
  let row = 'k';
  for (let x = 1; x <= 10; x++) row += x % 3 === 0 || y % 3 === 0 ? 'Y' : y < 3 ? 'z' : 'y';
  return row + 'k';
});

/** Churro: ridged golden stick dusted with cinnamon sugar. */
const KNIGHT_CHURRO = [
  '.kkkkkkkkkkkkkk.',
  'kphpphpphpphpphk',
  'kPpPpPpPwPpPpPpk',
  'kpPpPwPpPpPpPwPk',
  'kPPPPPPPPPPPPPPk',
  '.kkkkkkkkkkkkkk.',
];

/** Kite shield made of wafer, with a butter rim. */
const KNIGHT_SHIELD = [
  'kkkkkkkkkkkk',
  'kyyyyyyyyyyk',
  'kyhPhhPhhPyk',
  'kyPPPPPPPPyk',
  'kyhPhhPhhPyk',
  'kyhPhhPhhPyk',
  'kyPPPPPPPPyk',
  '.kyhPhhPhyk.',
  '.kyhPhhPhyk.',
  '..kyPPPPyk..',
  '...kyhhyk...',
  '....kyyk....',
  '.....kk.....',
];

const KNIGHT_SHORTBREAD = discMatrix(11, (dx, dy, r) => {
  if (r > 3.6) return Math.abs(dx) + Math.abs(dy) < 6 && (Math.round(dx + dy) % 2 === 0) ? 'Y' : 'y';
  return (Math.round(dx) === 0 || Math.round(dy) === 0) && r > 1 ? 'Y' : 'z';
});

/** Banner cloth: one strip, waved at draw time by slicing it into columns. */
const KNIGHT_FLAG = [
  'kkkkkkkkkkkkkkkk',
  'kwwwwwwwwwwwwwwk',
  'kwwwyywwwwyywwwk',
  'kwwyyyywwyyyywwk',
  'kwwwyywwwwyywwwk',
  'kwwwwwwwwwwwwwwk',
  'kwwwwwwwwwwwwwwk',
  'kwwwwwwwwwwwwwwk',
  'kwwkwwwwwwwkwwwk',
  'kkk.kkkkkkk.kkkk',
];

// ============================================================================
// HIGH-GRAPHICS ALCHEMIST POLISH
// ============================================================================

const ALCHEMIST_BEE_0 = [
  '...ww.ww.',
  '...wwkww.',
  '.kkkkkkk.',
  'kyktyktyk',
  'kyktyktyk',
  '.kkkkkkk.',
  '.........',
];

const ALCHEMIST_BEE_1 = [
  '.........',
  '.........',
  '.kkkkkkk.',
  'kyktyktyk',
  'kyktyktyk',
  '.kkwkwkk.',
  '...ww.ww.',
];

/** Soda bubble: a thin ring with a highlight. */
const ALCHEMIST_BUBBLE = discMatrix(8, (dx, dy, r) => (dx < -0.5 && dy < -0.5 && r > 1.4 && r < 2.6 ? 'w' : '.'));

const ALCHEMIST_PLUS = ['..kkk..', '..kwk..', 'kkkwkkk', 'kwwwwwk', 'kkkwkkk', '..kwk..', '..kkk..'];

/** Tiny strawberry (leafy cap, butter seeds) that bobs in the Strawberry Heal Pool. */
const ALCHEMIST_STRAWBERRY = [
  '..k.k.k..',
  '.kgkGkgk.',
  'kkgGgGgkk',
  'krwrrryrk',
  'kwryrrrrk',
  'krrrryrRk',
  '.kyrrrRk.',
  '.krrRyRk.',
  '..kRRRk..',
  '...kkk...',
];

// ============================================================================
// HIGH-GRAPHICS MOCHI BRAWLER POLISH
// ============================================================================

/** Taro leech bat, wings up / wings down. */
const MOCHI_BAT_0 = [
  'kk.........kk',
  'kvk.......kvk',
  'kvvk.k.k.kvvk',
  'kvvvkkkkkvvvk',
  '.kvvklwlkvvk.',
  '..kkklllkkk..',
  '....kkokk....',
  '.............',
];

const MOCHI_BAT_1 = [
  '.............',
  '.............',
  '.....k.k.....',
  '....kkkkk....',
  '.kkkklwlkkkk.',
  'kvvvklllkvvvk',
  'kvvk.kokk.vvk',
  'kk.........kk',
];

/** Soft mochi ball: cream dough with a pink blush and a shine. */
const MOCHI_BALL = discMatrix(14, (dx, dy, r) => {
  if (dx < -1.5 && dy < -1.5 && r > 2.2 && r < 4) return 'w';
  if (dy > 2.5 && r > 3) return 'O';
  if (r > 4.6 && dx > 0) return 'C';
  return 'c';
});

/** Glossy tapioca pearl. */
const MOCHI_PEARL = discMatrix(10, (dx, dy, r) => {
  if (dx < -0.5 && dy < -0.5 && r > 1 && r < 2.6) return 'w';
  if (r > 3.2) return 't';
  return 'S';
});

const MOCHI_BEAN = ['.kkkk.', 'kxxwxk', 'kxxxxk', 'kxxxxk', '.kkkk.'];

/** Four-point impact star. */
const MOCHI_STAR = [
  '.....k.....',
  '....kyk....',
  '....kyk....',
  '...kywyk...',
  'kkkkywykkkk',
  'kyyywwwyyyk',
  'kkkkywykkkk',
  '...kywyk...',
  '....kyk....',
  '....kyk....',
  '.....k.....',
];




export function bakeVfxSprites(): VfxSpriteAtlas {
  return {
    turretBase: bakeMirrored(TURRET_BASE_HALF, 8),
    turretArtillery: bakeMirrored(TURRET_ARTILLERY_HALF, 8),
    turretBarrel: bakeMatrix(TURRET_BARREL),
    turretBarrelDual: bakeMatrix(TURRET_BARREL_DUAL),
    totemMint: bakeMirrored(TOTEM_MINT_HALF, 8),
    totemAegis: bakeMirrored(TOTEM_AEGIS_HALF, 8),

    orbitalFlail: bakeMirrored(ORBITAL_FLAIL_HALF, 8),
    orbitalBlade: bakeMatrix(ORBITAL_BLADE),
    orbitalGreatsword: bakeMatrix(ORBITAL_GREATSWORD),
    orbitalWard: bakeMirrored(ORBITAL_WARD_HALF, 8),
    orbitalSingularity: bakeMirrored(ORBITAL_SINGULARITY_HALF, 8),
    orbitalFist: bakeMatrix(ORBITAL_FIST),
    vampOrb: bakeMirrored(VAMP_ORB_HALF, 8),
    projWindBlade: bakeMatrix(PROJ_WIND_BLADE),
    projFireTornado: bakeMatrix(PROJ_FIRE_TORNADO),
    projDashSlash: bakeMatrix(PROJ_DASH_SLASH),
    projFirestormHalo: bakeMirrored(PROJ_FIRESTORM_HALO_HALF, 8),
    projOrbGeneric: bakeMirrored(PROJ_ORB_GENERIC_HALF, 8),
    earthSpike: bakeMirrored(EARTH_SPIKE_HALF, 8),

    beamBody: bakeMatrix(BEAM_BODY),
    beamCore: bakeMatrix(BEAM_CORE),
    tetherSegment: bakeMatrix(TETHER_SEGMENT),
    lightningSegment: bakeMatrix(LIGHTNING_SEGMENT),
    chainLink: bakeMatrix(CHAIN_LINK),
    trailSegment: bakeMatrix(TRAIL_SEGMENT),
    slashArc: bakeMatrix(SLASH_ARC),

    zoneFill: bakeMirrored(ZONE_FILL_HALF, 8),
    zoneRingDashed: bakeMirrored(ZONE_RING_DASHED_HALF, 8),
    zoneRingSolid: bakeMirrored(ZONE_RING_SOLID_HALF, 8),
    zoneVortex: bakeMatrix(ZONE_VORTEX),
    novaRing: bakeMirrored(NOVA_RING_HALF, 8),
    telegraphLane: bakeMatrix(TELEGRAPH_LANE),
    telegraphChevron: bakeMatrix(TELEGRAPH_CHEVRON),
    telegraphCone: bakeMatrix(TELEGRAPH_CONE),
    telegraphRotArrow: bakeMatrix(TELEGRAPH_ROT_ARROW),
    shieldBubble: bakeMirrored(SHIELD_BUBBLE_HALF, 8),
    pickupGlow: bakeMirrored(PICKUP_GLOW_HALF, 8),
    ghostHalo: bakeMirrored(GHOST_HALO_HALF, 8),

    statusFrost: bakeMirrored(STATUS_FROST_HALF, 8),
    statusStun: bakeMirrored(STATUS_STUN_HALF, 8),
    statusTaunt: bakeMirrored(STATUS_TAUNT_HALF, 8),
    statusElite: bakeMirrored(STATUS_ELITE_HALF, 8),
    statusWindup: bakeMirrored(STATUS_WINDUP_HALF, 8),

    particleSpark: bakeMirrored(PARTICLE_SPARK_HALF, 8),
    particleDebris: bakeMirrored(PARTICLE_DEBRIS_HALF, 8),
    particlePuff: [
      bakeMirrored(PARTICLE_PUFF_0_HALF, 8),
      bakeMirrored(PARTICLE_PUFF_1_HALF, 8),
    ],
    particleTrail: [
      bakeMirrored(PARTICLE_TRAIL_0_HALF, 8),
      bakeMirrored(PARTICLE_TRAIL_1_HALF, 8),
    ],
    particleRing: bakeMirrored(NOVA_RING_HALF, 8),
    decalScorch: bakeMirrored(DECAL_SCORCH_HALF, 8),
    decalFrosting: bakeMirrored(DECAL_FROSTING_HALF, 8),

    pointerArrow: bakeMatrix(POINTER_ARROW),
    reviveCross: bakeMirrored(REVIVE_CROSS_HALF, 8),
    upgradeScroll: bakeMirrored(UPGRADE_SCROLL_HALF, 8),
    reticle: bakeMirrored(RETICLE_HALF, 8),
    joystickRing: bakeMirrored(JOYSTICK_RING_HALF, 8),
    joystickKnob: bakeMirrored(JOYSTICK_KNOB_HALF, 8),

    mageMarshmallow: [bakeMatrix(MAGE_MARSHMALLOW_0), bakeMatrix(MAGE_MARSHMALLOW_1)],
    mageMarshmallowToast: bakeMatrix(MAGE_MARSHMALLOW_0, MAGE_MARSHMALLOW_TOAST_OVERRIDES),
    mageSnowflake: bakeMatrix(MAGE_SNOWFLAKE),
    mageSparkle: bakeMatrix(MAGE_SPARKLE),
    mageCrack: bakeMatrix(MAGE_CRACK),
    mageMacaron: bakeMirrored(MAGE_MACARON_HALF, 8),
    mageTaffySegment: bakeMatrix(MAGE_TAFFY_SEGMENT),

    rangerPeppermint: bakeMatrix(RANGER_PEPPERMINT),
    rangerJawbreaker: bakeMatrix(RANGER_JAWBREAKER),
    rangerPopcorn: bakeMatrix(RANGER_POPCORN),
    rangerCandyCane: bakeMatrix(RANGER_CANDY_CANE),
    rangerBracket: bakeMatrix(RANGER_BRACKET),
    rangerSprinkle: bakeMatrix(RANGER_SPRINKLE),
    rangerGumdrop: bakeMatrix(RANGER_GUMDROP),
    rangerWrappedCandy: bakeMatrix(RANGER_WRAPPED_CANDY),
    rangerPopsicle: bakeMatrix(RANGER_POPSICLE),
    rangerBrittle: bakeMatrix(RANGER_BRITTLE),

    knightWaffle: bakeMatrix(KNIGHT_WAFFLE),
    knightChurro: bakeMatrix(KNIGHT_CHURRO),
    knightShield: bakeMatrix(KNIGHT_SHIELD),
    knightShortbread: bakeMatrix(KNIGHT_SHORTBREAD),
    knightFlag: bakeMatrix(KNIGHT_FLAG),

    alchemistBee: [bakeMatrix(ALCHEMIST_BEE_0), bakeMatrix(ALCHEMIST_BEE_1)],
    alchemistBubble: bakeMatrix(ALCHEMIST_BUBBLE),
    alchemistPlus: bakeMatrix(ALCHEMIST_PLUS),
    alchemistPlusMint: bakeMatrix(ALCHEMIST_PLUS, { w: PALETTE.mint }),
    alchemistStrawberry: bakeMatrix(ALCHEMIST_STRAWBERRY),

    mochiBat: [bakeMatrix(MOCHI_BAT_0), bakeMatrix(MOCHI_BAT_1)],
    mochiBall: bakeMatrix(MOCHI_BALL),
    mochiPearl: bakeMatrix(MOCHI_PEARL),
    mochiBean: bakeMatrix(MOCHI_BEAN),
    mochiStar: bakeMatrix(MOCHI_STAR),
  };
}
