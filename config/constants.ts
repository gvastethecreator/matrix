import type {
  GlyphSet,
  MouseEffect,
  StreamDirection,
  StreamMovement,
  Formation,
  ColorMode,
  PaletteName,
  RevealSource,
} from '../types.ts';

export const GLYPH_SET_TABLE: Record<Exclude<GlyphSet, 'custom'>, string> = {
  film: 'ﾊﾐﾋｰｳｼﾅﾓﾆｻﾜﾂｵﾘｱﾎﾃﾏｹﾒｴｶｷﾑﾕﾗｾﾈｽﾀﾇﾍ012345789Z:・."=*+-<>¦｜',
  katakana:
    'アァカサタナハマヤャラワガザダバパイィキシチニヒミリヰギジヂビピウゥクスツヌフムユュルグズブプエェケセテネヘメレヱゲゼデベペオォコソトノホモヨョロヲゴゾドボポヴッン',
  ascii: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz01234456789!@#$%^&*()_+-=[]{}|;:",.<>/?`~',
  binary: '01',
  runes: 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ',
  greek: 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρστυφχψω',
  math: '∀∂∃∄∅∇∈∉∋∌∎∏∐∑−∓∔∕∖∗∘∙√∛∜∝∞∟∠∡∢∣∤∥∦∧∨∩∪∫∬∮',
  kanji: '夢幻電脳水火風雷空雨月星光影心魂龍虎道無限零壱弐参真理記憶覚醒世界',
  genome: 'ATCGATCGU',
  braille: '⠁⠃⠇⠏⠟⠿⡿⣿⣷⣶⣤⣀⢀⢠⢰⢸⣸⣹⡇⠶⠛⠭⠪⠕⢕⡪',
  blocks: '░▒▓█▀▄▌▐▖▗▘▝▚▞',
  stars: '·∙•✦✧⋆✶✷✸✹✺✵⁕',
  emojis: '😂👍❤️😊🤔🔥🎉✨💯✅',
};

const MAX_GLYPHS = 1_000_000;
const MAX_STREAMS = 16_384;
const STRUCTURAL_REBUILD_MS = 100;

const directionVectors: Record<StreamDirection, [number, number]> = {
  down: [0, -1],
  up: [0, 1],
  left: [-1, 0],
  right: [1, 0],
  'down-left': [-Math.SQRT1_2, -Math.SQRT1_2],
  'down-right': [Math.SQRT1_2, -Math.SQRT1_2],
  'up-left': [-Math.SQRT1_2, Math.SQRT1_2],
  'up-right': [Math.SQRT1_2, Math.SQRT1_2],
};

export const glyphSets: readonly GlyphSet[] = [
  'film',
  'katakana',
  'binary',
  'ascii',
  'runes',
  'greek',
  'math',
  'kanji',
  'genome',
  'braille',
  'blocks',
  'stars',
  'emojis',
  'custom',
];
export const mouseEffects: readonly MouseEffect[] = ['grow', 'attract', 'repel', 'swirl', 'light', 'none'];
export const formations: readonly Formation[] = ['curtain', 'tunnel', 'vortex', 'globe', 'helix', 'funnel', 'ocean'];

export const fontFamilies: readonly string[] = [
  'monospace',
  'Zen Dots',
  'Orbitron',
  'Share Tech Mono',
  'Audiowide',
  'VT323',
  'Courier New',
  'Lucida Console',
  'Consolas',
  'Menlo',
  'Victor Mono',
  'Fira Code',
];

export const fontWeights: readonly string[] = ['normal', 'bold', '100', '300', '700', '900'];
export const streamDirections: readonly StreamDirection[] = [
  'down',
  'up',
  'left',
  'right',
  'down-left',
  'down-right',
  'up-left',
  'up-right',
];
export const streamMovements: readonly StreamMovement[] = ['linear', 'serpentine', 'zigzag', 'spiral', 'wave'];
export const colorModes: readonly ColorMode[] = [
  'monochrome',
  'rainbow-stream',
  'screen-gradient',
  'speed-based',
  'palette',
];
export const revealSources: readonly RevealSource[] = ['text', 'image', 'camera'];

// Three stops per palette; the 'palette' color mode spreads streams across them.
export const palettes: Record<PaletteName, readonly [string, string, string]> = {
  synthwave: ['#ff2a6d', '#b026ff', '#21e6c1'],
  ember: ['#ff3b00', '#ff9500', '#ffe066'],
  ice: ['#5ac8fa', '#a8f0ff', '#f2ffff'],
  toxic: ['#00ff9c', '#39ff14', '#c6ff00'],
  gold: ['#b8860b', '#ffd700', '#fff4b0'],
  blood: ['#5c0000', '#c1121f', '#ff8a8a'],
  aurora: ['#00e08a', '#2fd6e8', '#b44cff'],
  sakura: ['#d6336c', '#ff8fb3', '#ffc2d6'],
  plasma: ['#5a189a', '#f72585', '#ffd166'],
  abyss: ['#00427a', '#00a6c8', '#9ef3ff'],
  bone: ['#6b6459', '#c9bfae', '#fff8e7'],
};

// Lookup data the shared engine receives as its `tables` argument; the export serializes it beside the engine text.
export const engineTables = {
  directionVectors,
  colorModes,
  mouseEffects,
  streamMovements,
  palettes,
  GLYPH_SET_TABLE,
  MAX_GLYPHS,
  MAX_STREAMS,
  STRUCTURAL_REBUILD_MS,
};
