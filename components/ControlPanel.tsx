import React, { useEffect, useId, useState } from 'react';
import type { Config } from '../types';
import { palettes } from '../config/constants';
import { paletteNames, sections, type Control } from '../config/controls';
import { initialConfig } from '../config/initialConfig';
import { label, optionName, type Label } from '../config/labels';
import type { Lang } from '../utils/language';
import { presetGroups, presetName, presets, presetFor } from '../config/presets';
import PresetPreview from './PresetPreview';

type SetConfig = React.Dispatch<React.SetStateAction<Config>>;

interface ControlPanelProps {
  lang: Lang;
  config: Config;
  setConfig: SetConfig;
  applyPreset: (name: string) => void;
  /** Labels of the controls the last mutation changed. */
  mutation: Label[];
  onMutate: () => void;
  onReset: () => void;
  canUndo: boolean;
  onUndo: () => void;
  touring: boolean;
  onToggleTour: () => void;
  onFullscreen: () => void;
  pickRevealImage: () => void;
  onClose: () => void;
}

const SCRAMBLE = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄ01234589Z:.=*+<>';
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Resolves text out of random glyphs, like the rain settling into a word.
const useDecode = (text: string) => {
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (reducedMotion()) {
      setShown(text);
      return;
    }
    let frame = 0;
    let raf = 0;
    const tick = () => {
      frame += 1;
      const settled = Math.floor(frame / 2);
      setShown(
        Array.from(text, (char, i) =>
          i < settled || char === ' ' ? char : SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)],
        ).join(''),
      );
      if (settled < text.length) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text]);
  return shown;
};

const Decoded: React.FC<{ text: string; className?: string }> = ({ text, className }) => (
  <span className={className} aria-label={text}>
    <span aria-hidden="true">{useDecode(text)}</span>
  </span>
);

const decimals = (step: number) => (step >= 1 ? 0 : (String(step).split('.')[1]?.length ?? 2));

const ARROWS: Record<string, string> = {
  'up-left': '↖',
  up: '↑',
  'up-right': '↗',
  left: '←',
  right: '→',
  'down-left': '↙',
  down: '↓',
  'down-right': '↘',
};
const COMPASS = ['up-left', 'up', 'up-right', 'left', null, 'right', 'down-left', 'down', 'down-right'] as const;

const Field: React.FC<{
  lang: Lang;
  control: Control;
  config: Config;
  setConfig: SetConfig;
  pickRevealImage: () => void;
}> = ({ lang, control, config, setConfig, pickRevealImage }) => {
  const id = useId();
  const set = <K extends keyof Config>(key: K, value: Config[K]) => setConfig((prev) => ({ ...prev, [key]: value }));

  switch (control.kind) {
    case 'range': {
      const value = config[control.key];
      const fill = ((value - control.min) / (control.max - control.min)) * 100;
      return (
        <div className="mx-row">
          <label htmlFor={id} className="mx-label">
            {label(control.label, lang)}
          </label>
          <input
            id={id}
            type="range"
            className="mx-range"
            min={control.min}
            max={control.max}
            step={control.step}
            value={value}
            style={{ '--fill': `${Math.min(100, Math.max(0, fill))}%` } as React.CSSProperties}
            title={label('Double-click to reset', lang)}
            onChange={(event) => set(control.key, Number(event.target.value))}
            onDoubleClick={() => set(control.key, initialConfig[control.key])}
          />
          <output htmlFor={id} className="mx-value">
            {value.toFixed(decimals(control.step))}
          </output>
        </div>
      );
    }
    case 'toggle':
      return (
        <label className="mx-row mx-toggle">
          <span className="mx-label">{label(control.label, lang)}</span>
          <input
            type="checkbox"
            checked={config[control.key]}
            onChange={(event) => set(control.key, event.target.checked)}
          />
          <span className="mx-switch" aria-hidden="true">
            <i />
          </span>
        </label>
      );
    case 'choice':
      return (
        <fieldset className="mx-block">
          <legend className="mx-label">{label(control.label, lang)}</legend>
          <div className="mx-chips">
            {control.options.map((option) => (
              <label key={option} className="mx-chip">
                <input
                  type="radio"
                  name={id}
                  value={option}
                  checked={config[control.key] === option}
                  onChange={() => set(control.key, option as never)}
                />
                <span>{optionName(option, lang)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      );
    case 'select':
      return (
        <div className="mx-row">
          <label htmlFor={id} className="mx-label">
            {label(control.label, lang)}
          </label>
          <select
            id={id}
            className="mx-input mx-select"
            value={config[control.key]}
            onChange={(event) => set(control.key, event.target.value as never)}
          >
            {control.options.map((option) => (
              <option key={option} value={option}>
                {option === 'monospace' && lang === 'es' ? 'monoespaciada' : option}
              </option>
            ))}
          </select>
        </div>
      );
    case 'color':
      return (
        <div className="mx-row">
          <label htmlFor={id} className="mx-label">
            {label(control.label, lang)}
          </label>
          <input
            id={id}
            type="color"
            className="mx-color"
            value={config[control.key]}
            onChange={(event) => set(control.key, event.target.value as never)}
          />
          <span className="mx-value">{config[control.key]}</span>
        </div>
      );
    case 'text':
      return (
        <div className="mx-block">
          <label htmlFor={id} className="mx-label">
            {label(control.label, lang)}
          </label>
          {control.multiline ? (
            <textarea
              id={id}
              rows={2}
              className="mx-input"
              placeholder={label(control.placeholder, lang)}
              value={config[control.key]}
              onChange={(event) => set(control.key, event.target.value as never)}
            />
          ) : (
            <div className="mx-prompt">
              <span aria-hidden="true">&gt;</span>
              <input
                id={id}
                className="mx-input"
                placeholder={label(control.placeholder, lang)}
                value={config[control.key]}
                onChange={(event) => set(control.key, event.target.value as never)}
              />
            </div>
          )}
        </div>
      );
    case 'palette':
      return (
        <fieldset className="mx-block">
          <legend className="mx-label">{label('Palette', lang)}</legend>
          <div className="mx-palettes">
            {paletteNames.map((name) => (
              <label key={name} className="mx-palette">
                <input type="radio" name={id} checked={config.palette === name} onChange={() => set('palette', name)} />
                <span className="mx-swatches" aria-hidden="true">
                  {palettes[name].map((color) => (
                    <i key={color} style={{ background: color }} />
                  ))}
                </span>
                <span>{optionName(name, lang)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      );
    case 'direction':
      return (
        <fieldset className="mx-block">
          <legend className="mx-label">{label('Flow', lang)}</legend>
          <div className="mx-compass">
            {COMPASS.map((direction, i) =>
              direction ? (
                <label key={direction} className="mx-chip" title={optionName(direction, lang)}>
                  <input
                    type="radio"
                    name={id}
                    aria-label={optionName(direction, lang)}
                    checked={config.streamDirection === direction}
                    onChange={() => set('streamDirection', direction)}
                  />
                  <span>{ARROWS[direction]}</span>
                </label>
              ) : (
                <span key={i} className="mx-compass-core" aria-hidden="true">
                  ◉
                </span>
              ),
            )}
          </div>
        </fieldset>
      );
    case 'image':
      return (
        <div className="mx-block">
          <span className="mx-label">{label('Image', lang)}</span>
          <div className="mx-image">
            {config.revealImage ? (
              <img src={config.revealImage} alt={label('Reveal source', lang)} />
            ) : (
              <span>{label('no signal', lang)}</span>
            )}
            <button type="button" className="mx-button" onClick={pickRevealImage}>
              &gt; {label('load image', lang)}
            </button>
          </div>
        </div>
      );
  }
};

const PresetCard: React.FC<{ lang: Lang; name: string; active: boolean; onApply: () => void }> = ({
  lang,
  name,
  active,
  onApply,
}) => (
  <button type="button" className="mx-preset" aria-pressed={active} onClick={onApply}>
    <PresetPreview preset={presetFor(name, lang)} />
    <span className="mx-preset-name">
      {active ? '▶ ' : ''}
      {presetName(name, lang)}
    </span>
  </button>
);

const PRESET_TAB = 'presets';

const ControlPanel: React.FC<ControlPanelProps> = ({
  config,
  setConfig,
  lang,
  applyPreset,
  mutation,
  onMutate,
  onReset,
  canUndo,
  onUndo,
  touring,
  onToggleTour,
  onFullscreen,
  pickRevealImage,
  onClose,
}) => {
  const [tab, setTab] = useState(PRESET_TAB);
  type Group = keyof typeof presetGroups;
  const groups: ('all' | Group)[] = ['all', ...(Object.keys(presetGroups) as Group[])];
  const [group, setGroup] = useState<'all' | Group>('all');
  const shownPresets = group === 'all' ? Object.keys(presets) : presetGroups[group];
  const tabs = [{ id: PRESET_TAB, title: 'Presets' as const }, ...sections];
  const section = sections.find((s) => s.id === tab);
  const title = section ? section.title : 'Presets';

  return (
    <>
      <header className="mx-header">
        <div>
          <Decoded text="MATRIX" className="mx-brand" />
          <p className="mx-sub">
            {label('rain control', lang)} // {presetName(config.preset, lang)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <kbd className="mx-kbd">H</kbd>
          <button
            type="button"
            className="mx-icon"
            onClick={onFullscreen}
            aria-label={label('Fullscreen (F)', lang)}
            title={label('Fullscreen (F)', lang)}
          >
            ⛶
          </button>
          <button
            type="button"
            className="mx-icon"
            onClick={onClose}
            aria-label={label('Hide controls (H)', lang)}
            title="H"
          >
            ×
          </button>
        </div>
      </header>

      <nav className="mx-tabs" role="tablist" aria-label={label('Sections', lang)}>
        {tabs.map((t, i) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="mx-tabpanel"
            className="mx-tab"
            onClick={() => setTab(t.id)}
          >
            <span>{String(i).padStart(2, '0')}</span>
            {label(t.title, lang)}
          </button>
        ))}
      </nav>

      <div className="mx-mutate">
        <button
          type="button"
          className="mx-button mx-button-primary"
          onClick={onMutate}
          title={label('Change 3 to 5 random controls (M)', lang)}
        >
          &gt; {label('mutate', lang)}
        </button>
        <button
          type="button"
          className="mx-button"
          onClick={onUndo}
          disabled={!canUndo}
          title={label('Undo (Z)', lang)}
        >
          {label('undo', lang)}
        </button>
        <p aria-live="polite">
          {mutation.length ? (
            <Decoded
              text={`~ ${mutation
                .map((key) => label(key, lang))
                .join(' · ')
                .toLowerCase()}`}
            />
          ) : (
            label('tweak a few random controls', lang)
          )}
        </p>
      </div>

      <div
        id="mx-tabpanel"
        role="tabpanel"
        aria-labelledby={`tab-${tab}`}
        className="mx-body min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
      >
        <h2 className="mx-title">
          <span aria-hidden="true">&gt; </span>
          <Decoded text={label(title, lang).toUpperCase()} />
          <span className="mx-caret" aria-hidden="true" />
        </h2>

        {section ? (
          section.controls
            .filter((control) => !control.when || control.when(config))
            .map((control) => (
              <Field
                key={'key' in control ? control.key : control.kind}
                lang={lang}
                control={control}
                config={config}
                setConfig={setConfig}
                pickRevealImage={pickRevealImage}
              />
            ))
        ) : (
          <>
            <div className="mx-chips mx-groups" role="radiogroup" aria-label={label('Preset groups', lang)}>
              {groups.map((name) => (
                <label key={name} className="mx-chip">
                  <input type="radio" name="preset-group" checked={group === name} onChange={() => setGroup(name)} />
                  <span>{optionName(name, lang)}</span>
                </label>
              ))}
            </div>
            <div className="mx-presets">
              {shownPresets.map((name) => (
                <PresetCard
                  lang={lang}
                  key={name}
                  name={name}
                  active={config.preset === name}
                  onApply={() => applyPreset(name)}
                />
              ))}
            </div>
            <div className="mx-actions">
              <button type="button" className="mx-button" onClick={onReset}>
                &gt; {label('factory reset', lang)}
              </button>
              <button
                type="button"
                className="mx-button"
                aria-pressed={touring}
                onClick={onToggleTour}
                title={label('Play every preset in turn (T)', lang)}
              >
                {label(touring ? '■ stop tour' : '> play tour', lang)}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
};

export default ControlPanel;
