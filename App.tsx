import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import type { Config } from './types';
import ParticleCanvas from './components/ParticleCanvas';
import engineSource from './engine/matrixRain.js?raw';
import { applyPreset, factoryConfig, UI_VISIBLE_STORAGE_KEY } from './config/configState';
import { language, updateHead } from './utils/language';
import { label, type Label } from './config/labels';
import { presetGroups, presetName, presets } from './config/presets';
import { generateStandaloneHtml } from './utils/exportHtml';
import { createPersistScheduler, loadConfig } from './utils/persist';
import ControlPanel from './components/ControlPanel';
import { customGlyphNotice, editorShortcut, persistErrorMessage, readUiVisible, type Shortcut } from './utils/editorUx';
import { mutateConfig } from './utils/random';
import { readRevealImage } from './utils/revealImage';

// Controls fade out after this long without input, unless the pointer or focus is inside the panel.
const IDLE_MS = 2500;

const TOUR_MS = 14_000;
const HISTORY_LIMIT = 50;
// Stepping and touring skip presets that would ask for the camera or microphone.
const steppable = Object.keys(presets).filter((name) => !presetGroups.live.includes(name));

const toggleFullscreen = () => {
  const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  change.catch((error: unknown) => console.warn('Fullscreen unavailable:', error));
};

const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

const downloadHtml = (html: string) => {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `matrix-digital-rain-${Date.now()}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

// Frames the browser actually presents, sampled twice a second for the status line.
const useFps = () => {
  const [fps, setFps] = useState(0);
  useEffect(() => {
    let frames = 0;
    let start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      frames += 1;
      if (now - start >= 500) {
        setFps(Math.round((frames * 1000) / (now - start)));
        frames = 0;
        start = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return fps;
};

// Own component so the twice-a-second update re-renders only this label.
const Fps = () => <span>{useFps()} fps</span>;

const storage = {
  getItem(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string) {
    localStorage.setItem(key, value);
  },
};
const locale = language('matrix.language');
const initialLang = locale.select(locale.initial);
updateHead(initialLang);

const App: React.FC = () => {
  const [lang, setLang] = useState(initialLang);

  const [persistError, setPersistError] = useState<typeof persistErrorMessage | null>(null);
  const [backend, setBackend] = useState<string | null>(null);
  const persist = useMemo(
    () => createPersistScheduler(storage, (saved) => setPersistError(saved ? null : persistErrorMessage)),
    [],
  );
  const [config, setConfig] = useState<Config>(() => loadConfig(storage));
  const [isUiVisible, setIsUiVisible] = useState(() => readUiVisible(storage.getItem(UI_VISIBLE_STORAGE_KEY)));
  const [idle, setIdle] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'loading' | 'success' | 'downloaded' | 'error'>('idle');
  const copyResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const history = useRef<Config[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [mutation, setMutation] = useState<Label[]>([]);
  const [touring, setTouring] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (copyResetTimer.current) clearTimeout(copyResetTimer.current);
      persist.flush();
    },
    [persist],
  );

  useEffect(() => {
    persist.push(config);
  }, [config, persist]);

  useEffect(() => {
    try {
      storage.setItem(UI_VISIBLE_STORAGE_KEY, String(isUiVisible));
    } catch {
      setPersistError(persistErrorMessage);
    }
  }, [isUiVisible]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => {
        const panel = panelRef.current;
        if (panel?.matches(':hover') || panel?.contains(document.activeElement)) wake();
        else setIdle(true);
      }, IDLE_MS);
    };
    const events = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const;
    events.forEach((name) => window.addEventListener(name, wake, { passive: true }));
    wake();
    return () => {
      clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, wake));
    };
  }, []);

  // Whole-look changes can be undone; single controls reset with a double click.
  const replaceConfig = (next: Config, changed: Label[] = []) => {
    history.current = [...history.current.slice(1 - HISTORY_LIMIT), config];
    setCanUndo(true);
    setMutation(changed);
    setConfig(next);
  };
  const stepPreset = (offset: number) => {
    const current = steppable.indexOf(config.preset ?? '');
    const start = current < 0 && offset < 0 ? 0 : current;
    replaceConfig(applyPreset(config, steppable[(start + offset + steppable.length) % steppable.length], lang));
  };
  const mutate = () => {
    setTouring(false);
    const result = mutateConfig(config);
    replaceConfig(result.config, result.changed);
  };
  const undo = () => {
    const previous = history.current.pop();
    if (!previous) return;
    setTouring(false);
    setCanUndo(history.current.length > 0);
    setMutation([]);
    setConfig(previous);
  };
  const actions: Record<Shortcut, () => void> = {
    panel: () => setIsUiVisible((visible) => !visible),
    next: () => stepPreset(1),
    previous: () => stepPreset(-1),
    mutate,
    undo,
    fullscreen: toggleFullscreen,
    tour: () => setTouring((on) => !on),
  };
  // The listeners below stay mounted and always call the latest closures.
  const actionsRef = useRef(actions);
  useEffect(() => {
    actionsRef.current = actions;
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const shortcut = editorShortcut(event);
      // Holding a key must not race through presets.
      if (!shortcut || event.repeat) return;
      event.preventDefault();
      actionsRef.current[shortcut]();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!touring) return;
    const timer = setInterval(() => {
      if (!document.hidden) actionsRef.current.next();
    }, TOUR_MS);
    return () => clearInterval(timer);
  }, [touring]);

  const pickRevealImage = useCallback(() => imageInputRef.current?.click(), []);

  const onRevealImage = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const revealImage = await readRevealImage(file);
      setConfig((prev) => ({ ...prev, revealSource: 'image', revealImage }));
    } catch {
      setPersistError({ en: 'Couldn’t read the image.', es: 'No se pudo leer la imagen.' });
    }
  }, []);

  const handleCopyHtml = useCallback(async () => {
    if (copyResetTimer.current) clearTimeout(copyResetTimer.current);
    setCopyState('loading');
    try {
      const html = generateStandaloneHtml(config, engineSource, lang);
      if (await copyText(html)) {
        setCopyState('success');
      } else {
        downloadHtml(html);
        setCopyState('downloaded');
      }

      copyResetTimer.current = setTimeout(() => setCopyState('idle'), 3000);
    } catch {
      setCopyState('error');
      copyResetTimer.current = setTimeout(() => setCopyState('idle'), 3000);
    }
  }, [config, lang]);

  const handleDownloadHtml = useCallback(() => {
    downloadHtml(generateStandaloneHtml(config, engineSource, lang));
  }, [config, lang]);

  const charsetNotice = customGlyphNotice(config);
  const fade = `transition-opacity duration-500 ${idle ? 'opacity-0' : 'opacity-100'}`;

  return (
    <main
      className={`relative h-screen w-screen overflow-hidden bg-black font-mono text-white ${idle ? 'cursor-none' : ''}`}
    >
      <div className="absolute inset-0 z-0">
        <ParticleCanvas config={config} onBackend={setBackend} />
      </div>

      <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={onRevealImage} />

      {!isUiVisible && (
        <button
          onClick={() => setIsUiVisible(true)}
          aria-label={label('Show controls (H)', lang)}
          title={label('Show controls (H)', lang)}
          className={`mx-handle fixed top-4 right-4 z-40 ${fade}`}
        >
          &gt;_
        </button>
      )}

      {!isUiVisible && (
        <p key={config.preset ?? 'custom'} className="mx-nameplate" aria-live="polite">
          {presetName(config.preset, lang)}
        </p>
      )}

      <aside
        ref={panelRef}
        aria-label={label('Matrix controls', lang)}
        inert={!isUiVisible}
        className={`mx-panel fixed inset-y-0 right-0 z-30 flex w-[22rem] max-w-[92vw] flex-col transition-[translate,opacity] duration-300 ease-out ${isUiVisible ? 'translate-x-0' : 'translate-x-full'} ${idle ? 'opacity-0' : 'opacity-100'}`}
      >
        <ControlPanel
          lang={lang}
          config={config}
          setConfig={setConfig}
          applyPreset={(name) => {
            setTouring(false);
            replaceConfig(applyPreset(config, name, lang));
          }}
          mutation={mutation}
          onMutate={mutate}
          onReset={() => replaceConfig(factoryConfig())}
          canUndo={canUndo}
          onUndo={undo}
          touring={touring}
          onToggleTour={actions.tour}
          onFullscreen={toggleFullscreen}
          pickRevealImage={pickRevealImage}
          onClose={() => setIsUiVisible(false)}
        />

        <footer className="mx-footer">
          <div className="flex gap-2">
            <button
              onClick={handleCopyHtml}
              disabled={copyState !== 'idle'}
              aria-live="polite"
              className="mx-button mx-button-primary flex-1"
            >
              {copyState === 'idle' && label('> export html', lang)}
              {copyState === 'loading' && label('> compiling...', lang)}
              {copyState === 'success' && label('> copied to clipboard', lang)}
              {copyState === 'downloaded' && label('> downloaded', lang)}
              {copyState === 'error' && label('> error', lang)}
            </button>
            <button onClick={handleDownloadHtml} className="mx-button">
              &gt; {label('download', lang)}
            </button>
          </div>
          <p className="mx-status">
            <span>{backend ?? label('booting', lang)}</span>
            <Fps />
            <span>
              {config.numColumns} {label('streams', lang)}
            </span>
          </p>
          <nav className="mx-language" aria-label={label('Language', lang)}>
            {(['en', 'es'] as const).map((code) => (
              <a
                key={code}
                href={locale.href(code)}
                hrefLang={code}
                lang={code}
                aria-label={code === 'es' ? 'Español' : 'English'}
                aria-current={code === lang ? 'page' : undefined}
                onClick={(event) => {
                  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  locale.select(code, true);
                  updateHead(code);
                  setLang(code);
                }}
              >
                {code.toUpperCase()}
              </a>
            ))}
          </nav>
        </footer>
      </aside>

      {charsetNotice && (
        <div className="fixed top-20 left-1/2 z-40 max-w-[min(90vw,28rem)] -translate-x-1/2 rounded-md bg-amber-950/90 px-4 py-2 text-sm text-amber-100">
          {charsetNotice[lang]}
        </div>
      )}

      {persistError && (
        <div
          className="fixed bottom-8 left-1/2 z-[70] max-w-[min(90vw,32rem)] -translate-x-1/2 rounded-md bg-amber-950/95 px-4 py-3 text-sm text-amber-100"
          role="alert"
        >
          <span>{persistError[lang]}</span>
          <button className="ml-4 font-bold text-white underline" onClick={() => setPersistError(null)}>
            {label('Close', lang)}
          </button>
        </div>
      )}
    </main>
  );
};

export default App;
