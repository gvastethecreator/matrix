import { presetName } from '../config/presets.ts';
import type { Lang } from './language.ts';
import type { Config } from '../types.ts';
import { THREE_MODULE_VERSION } from '../config/enginePin.ts';
import { engineTables } from '../config/constants.ts';

// Google Fonts families the editor offers; the rest are system fonts. The editor loads them in index.html.
const WEB_FONTS: Record<string, string> = {
  'Zen Dots': 'Zen+Dots',
  Orbitron: 'Orbitron:wght@400..900',
  'Share Tech Mono': 'Share+Tech+Mono',
  Audiowide: 'Audiowide',
  VT323: 'VT323',
};

const fontLink = (family: string): string =>
  WEB_FONTS[family]
    ? `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${WEB_FONTS[family]}&display=swap">`
    : '';

export const generateStandaloneHtml = (config: Config, engineSource: string, lang: Lang = 'en'): string => {
  if (!config || typeof config.numColumns !== 'number' || config.numColumns <= 0) {
    return lang === 'es'
      ? '<!-- ERROR: La cantidad de columnas tiene que ser mayor que cero. -->'
      : '<!-- ERROR: The column count must be positive. -->';
  }

  const fullScript = `
        import * as THREE from 'https://unpkg.com/three@${THREE_MODULE_VERSION}/build/three.webgpu.js';

        const initialConfig = ${JSON.stringify(config)};
        const tables = ${JSON.stringify(engineTables)};

        ${engineSource.replace(/^export /gm, '')}

        window.addEventListener('load', () => {
            const canvas = document.getElementById('matrix-canvas');
            if (canvas) {
                runMatrixAnimation(THREE, canvas, initialConfig, tables);
            } else {
                console.error('Canvas not found');
            }
        });
    `;

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no">
    <title>${lang === 'es' ? 'Lluvia digital de Matrix' : 'Matrix Digital Rain'} - ${presetName(config.preset, lang)}</title>
    <meta name="description" content="${lang === 'es' ? 'Lluvia digital de Matrix creada con Three.js' : 'Generated Matrix Digital Rain animation using Three.js'}">
    ${fontLink(config.fontFamily)}
    <style>
        body { 
            margin: 0; 
            padding: 0;
            overflow: hidden; 
            background-color: ${config.backgroundColor}; 
            cursor: crosshair; 
            user-select: none;
            -webkit-user-select: none;
        }
        canvas { 
            display: block; 
            width: 100vw; 
            height: 100vh; 
        }
    </style>
</head>
<body>
    <canvas id="matrix-canvas"></canvas>
    <!-- Use the same Three.js version as the editor. -->
    <script type="module">
        ${fullScript}
    </script>
</body>
</html>`;
};
