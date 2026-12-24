import React, { useEffect, useRef } from 'react';
import type { Config } from '../types';
import { GLYPH_SET_TABLE, palettes } from '../config/constants';

const WIDTH = 156;
const HEIGHT = 64;
const STREAMS = 34;
const TRAIL = 9;

// Same sketch every time for the same preset.
const seeded = (seed: number) => () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
};

const FLOW: Partial<Record<Config['streamDirection'], number>> = {
  up: Math.PI,
  left: Math.PI / 2,
  right: -Math.PI / 2,
  'down-left': Math.PI / 4,
  'down-right': -Math.PI / 4,
  'up-left': (Math.PI * 3) / 4,
  'up-right': (-Math.PI * 3) / 4,
};

type Mark = { x: number; y: number; size: number; light: number };

// Flat sketch of each engine formation: lane is -1 to 1 across streams, u is 0 to 1 along one.
const place = (preset: Config, lane: number, u: number, seed: number): Mark => {
  const twist = preset.shapeTwist;
  const zoom = HEIGHT * preset.shapeSize;
  const angle = lane * Math.PI;
  switch (preset.formation) {
    case 'tunnel': {
      const turn = angle + (1 - u) * twist * 2.7;
      const radius = HEIGHT * 0.13 * Math.exp(u * 2.4);
      return { x: Math.cos(turn) * radius, y: Math.sin(turn) * radius, size: 2.5 + u * 6, light: 1.1 - u * 0.5 };
    }
    case 'vortex': {
      const turn = angle + u * twist * 4.5;
      const radius = Math.exp(u * -2.4);
      const [x, y] = [Math.cos(turn) * radius * zoom * 0.8, Math.sin(turn) * radius * zoom * 0.42];
      return { x: x + y * 0.28, y: y - x * 0.28, size: 2 + radius * 5, light: 0.4 + u };
    }
    case 'globe': {
      const front = Math.sin(angle);
      const ring = Math.sin(u * Math.PI) * zoom * 0.44;
      return {
        x: Math.cos(angle) * ring,
        y: -Math.cos(u * Math.PI) * zoom * 0.44,
        size: 4.5,
        light: front > 0 ? 1 : 0.15,
      };
    }
    case 'helix': {
      const x = (u - 0.5) * WIDTH * 1.1;
      const turn = x * 0.055 * (twist || 1) + (seed > 0.5 ? Math.PI : 0) + lane * 0.3;
      return { x, y: Math.sin(turn) * HEIGHT * 0.32, size: 5, light: 0.65 + Math.cos(turn) * 0.4 };
    }
    case 'funnel': {
      const turn = angle + u * twist * 6;
      const radius = zoom * (0.05 + 0.75 * (1 - u) ** 1.7);
      return {
        x: Math.cos(turn) * radius,
        y: (u - 0.5) * HEIGHT - Math.sin(turn) * radius * 0.2,
        size: 3 + (1 - u) * 3,
        light: 0.7 + Math.sin(turn) * 0.4,
      };
    }
    case 'ocean': {
      const near = u * u;
      const swell = Math.sin(lane * 7 + u * 9) * near * 7;
      return {
        x: lane * WIDTH * (0.35 + near * 1.3),
        y: near * HEIGHT * 0.6 - 7 + swell,
        size: 2.5 + near * 6,
        light: 0.6,
      };
    }
    default: {
      const flow = FLOW[preset.streamDirection] ?? 0;
      const reach = flow % Math.PI === 0 ? HEIGHT : WIDTH;
      const [across, along] = [(lane * (WIDTH + HEIGHT - (reach === WIDTH ? 60 : 50))) / 2, (u - 0.5) * reach * 1.1];
      return {
        x: across * Math.cos(flow) - along * Math.sin(flow),
        y: across * Math.sin(flow) + along * Math.cos(flow),
        size: Math.min(11, 4 + preset.fontSize * 0.2 * (0.5 + seed)),
        light: preset.useZAxis ? 0.35 + seed * 0.75 : 0.95,
      };
    }
  }
};

const colorAt = (preset: Config, hue: number, height: number) => {
  if (preset.colorMode === 'palette') return palettes[preset.palette][Math.min(2, Math.floor(hue * 3))];
  if (preset.colorMode === 'rainbow-stream') return `hsl(${hue * 360}, 85%, 55%)`;
  if (preset.colorMode === 'screen-gradient') return `hsl(${(1 - height) * 250}, 80%, 55%)`;
  if (preset.colorMode === 'speed-based') return `hsl(${126 * (1 - hue)}, 90%, 50%)`;
  return preset.glyphColor;
};

const paint = (ctx: CanvasRenderingContext2D, preset: Config) => {
  const random = seeded(preset.numColumns * 31 + Math.round(preset.shapeTwist * 100) + preset.fontSize);
  const glyphs = Array.from(
    preset.glyphSet === 'custom' ? preset.customGlyphSet || '01' : GLYPH_SET_TABLE[preset.glyphSet],
  );
  ctx.globalAlpha = 1;
  ctx.fillStyle = preset.backgroundColor;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < STREAMS; i++) {
    const [lane, head, hue, seed] = [random() * 2 - 1, 0.15 + random(), random(), random()];
    for (let index = TRAIL - 1; index >= 0; index--) {
      const u = head - index * 0.075;
      if (u < 0 || u > 1) continue;
      const mark = place(preset, lane, u, seed);
      const [x, y] = [WIDTH / 2 + mark.x, HEIGHT / 2 + mark.y];
      ctx.globalAlpha = Math.min(1, Math.max(0, (1 - index / TRAIL) * mark.light * (preset.message ? 0.45 : 1)));
      ctx.fillStyle = index === 0 ? preset.leaderColor : colorAt(preset, hue, y / HEIGHT);
      ctx.font = `${preset.fontWeight} ${mark.size.toFixed(1)}px ${preset.fontFamily}, monospace`;
      ctx.fillText(glyphs[Math.floor(random() * glyphs.length)], x, y);
    }
  }
  if (!preset.message) return;
  ctx.globalAlpha = 1;
  ctx.fillStyle = preset.leaderColor;
  ctx.font = 'bold 12px monospace';
  ctx.fillText(preset.message, WIDTH / 2, HEIGHT / 2, WIDTH - 12);
};

const PresetPreview: React.FC<{ preset: Config }> = ({ preset }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = WIDTH * ratio;
    canvas.height = HEIGHT * ratio;
    ctx.scale(ratio, ratio);
    paint(ctx, preset);
  }, [preset]);
  return <canvas ref={canvasRef} className="mx-preset-view" aria-hidden="true" />;
};

export default PresetPreview;
