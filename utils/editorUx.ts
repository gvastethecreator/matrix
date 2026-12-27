import type { Lang } from './language.ts';
import type { Config } from '../types.ts';

export const persistErrorMessage: Record<Lang, string> = {
  en: 'This browser couldn’t save your settings.',
  es: 'No se pudo guardar la configuración en este navegador.',
};

export const readUiVisible = (raw: string | null): boolean => raw !== 'false';

export const customGlyphNotice = (config: Pick<Config, 'glyphSet' | 'customGlyphSet'>): Record<Lang, string> | null => {
  if (config.glyphSet !== 'custom') return null;
  if (config.customGlyphSet.trim()) return null;
  return {
    en: 'Your character set is empty. Type some characters to replace the placeholder.',
    es: 'Escribí los caracteres que querés ver en la lluvia. Mientras tanto, vas a ver un símbolo de ejemplo.',
  };
};

export type Shortcut = 'panel' | 'next' | 'previous' | 'mutate' | 'undo' | 'fullscreen' | 'tour';

const SHORTCUTS: Record<string, Shortcut> = {
  h: 'panel',
  m: 'mutate',
  z: 'undo',
  f: 'fullscreen',
  t: 'tour',
  arrowright: 'next',
  arrowleft: 'previous',
};

type ShortcutEvent = Pick<KeyboardEvent, 'key' | 'target' | 'ctrlKey' | 'metaKey' | 'altKey'>;

// Escape always toggles the panel. The other keys stand down while the user types or presses a shortcut
// chord, and the arrows also leave sliders, chips and tabs alone.
export const editorShortcut = (event: ShortcutEvent): Shortcut | null => {
  if (event.key === 'Escape') return 'panel';
  const shortcut = SHORTCUTS[event.key.toLowerCase()];
  if (!shortcut || event.ctrlKey || event.metaKey || event.altKey) return null;
  const target = event.target as Element | null;
  // Sliders, switches and chips keep focus after a click; only text entry should swallow letters.
  const busy =
    shortcut === 'next' || shortcut === 'previous'
      ? 'textarea, select, [contenteditable="true"], input'
      : 'textarea, select, [contenteditable="true"], input:not([type="range"], [type="checkbox"], [type="radio"], [type="color"])';
  return target?.closest?.(busy) ? null : shortcut;
};
