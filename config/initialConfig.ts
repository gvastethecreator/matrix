import type { Config } from '../types.ts';

export const initialConfig: Config = {
  // General
  numColumns: 420,
  glyphSet: 'film',
  customGlyphSet: '01',
  message: '',
  revealSource: 'text',
  revealImage: '',
  revealInvert: false,

  // Appearance
  fontSize: 18,
  fontFamily: 'monospace',
  fontWeight: 'normal',
  backgroundColor: '#000000',

  colorMode: 'monochrome',
  glyphColor: '#00ff41',
  leaderColor: '#c8ffc8',
  palette: 'synthwave',

  fadeOutSpeed: 0.25,
  characterSpacing: 1.0,
  baseRotation: 0,
  rotationSpeed: 0,
  cellSnap: true,

  // Glow Effect
  useGlow: true,
  glowColor: '#33ff77',
  glowIntensity: 1.8,

  // Ghosting Effect
  useGhosting: false,
  ghostingIntensity: 0.5,

  // Post-processing
  bloomRadius: 0.7,
  chromaticAberration: 0.1,
  scanlines: 0.08,
  crtCurve: 0,
  lightSweep: 0.25,
  adaptiveQuality: true,
  vignette: 0.45,
  grain: 0.1,

  // Behavior
  minSpeed: 2,
  maxSpeed: 8,
  glitchChance: 0.01,
  characterSwapRate: 0.02,
  minTrailLength: 10,
  maxTrailLength: 40,
  streamDirection: 'down',
  streamMovement: 'linear',
  movementAmplitude: 10,
  movementFrequency: 0.1,
  gust: 0.15,

  // Formation
  formation: 'curtain',
  shapeSize: 1,
  shapeTwist: 1,
  shapeSpin: 0.08,

  // 3D Effect
  useZAxis: true,
  perspective: 480,
  minZ: -160,
  maxZ: 800,
  depthLayers: 0,
  depthOfField: 0.35,
  focusDepth: 0.15,
  cameraDrift: 0.35,

  // Audio
  audioReactive: false,
  audioSensitivity: 1,

  // Interactivity
  mouseEffect: 'grow',
  mouseRadius: 150,
  mouseForce: 8,
  useSplashEffect: true,
  splashRadius: 100,
  splashForce: 5,
};
