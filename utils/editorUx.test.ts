import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { customGlyphNotice, editorShortcut, persistErrorMessage, readUiVisible } from './editorUx.ts';

test('UX-04 stealth persistence parses booleans', () => {
  assert.equal(readUiVisible(null), true);
  assert.equal(readUiVisible('false'), false);
  assert.equal(readUiVisible('true'), true);
  assert.equal(readUiVisible('invalid'), true);
});

test('UX-07 empty custom charset notice', () => {
  assert.ok(customGlyphNotice({ glyphSet: 'custom', customGlyphSet: '' }));
  assert.equal(customGlyphNotice({ glyphSet: 'katakana', customGlyphSet: '' }), null);
});

test('UX-09 persist error message tells the user it could not save', () => {
  assert.ok(persistErrorMessage.includes('guardar'));
});

test('UX surface: App wires download, collapsible panel, and notices', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.equal(app.includes('handleDownloadHtml'), true);
  assert.equal(app.includes('inert={!isUiVisible}'), true);
  assert.equal(app.includes('editorShortcut(event)'), true);
  assert.equal(app.includes('persistErrorMessage'), true);
  assert.equal(app.includes('customGlyphNotice'), true);
  assert.equal(app.includes('factoryConfig()'), true);
});

const shortcut = (key: string, target: unknown, ctrlKey = false) =>
  editorShortcut({ key, target: target as EventTarget, ctrlKey, metaKey: false, altKey: false });

test('UX-01 shortcuts are ignored while typing or in chords, and arrows leave sliders alone', () => {
  const field = { closest: (selector: string) => (selector.includes('input') ? {} : null) };
  const canvas = { closest: () => null };
  const slider = { closest: (selector: string) => (selector.includes(':not(') ? null : {}) };
  assert.equal(shortcut('Escape', field), 'panel');
  assert.equal(shortcut('h', canvas), 'panel');
  assert.equal(shortcut('H', null), 'panel');
  assert.equal(shortcut('h', field), null);
  assert.equal(shortcut('h', canvas, true), null);
  assert.equal(shortcut('j', canvas), null);
  assert.equal(shortcut('h', slider), 'panel');
  assert.equal(shortcut('ArrowRight', canvas), 'next');
  assert.equal(shortcut('ArrowRight', slider), null);
});
