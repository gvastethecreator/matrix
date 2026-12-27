export type Lang = 'en' | 'es';
export type Choice = Lang | 'auto';

export function language(key: string, file = '') {
  const spanish = /\/es\/(?:index\.html|toy\.html)?$/.test(location.pathname);
  const base = new URL(spanish ? '../' : './', location.href);
  function href(lang: Lang) {
    const path = (lang === 'es' ? 'es/' : '') + (file || (location.protocol === 'file:' ? 'index.html' : ''));
    return new URL(path, base).href + location.search + location.hash;
  }
  let saved: Choice = 'auto';
  try {
    const value = localStorage.getItem(key);
    if (value === 'es' || value === 'en') saved = value;
  } catch {
    // The links still work without storage.
  }
  const preferred = navigator.languages.find((tag) => /^(en|es)(-|$)/i.test(tag));
  const automatic = preferred?.toLowerCase().startsWith('es') ? 'es' : 'en';
  const robot =
    navigator.webdriver ||
    /bot|crawler|spider|slurp|facebookexternalhit|preview|lighthouse|headless|whatsapp/i.test(navigator.userAgent);
  const initial: Choice = spanish ? 'es' : robot ? 'en' : saved;

  function select(choice: Choice, remember = false): Lang {
    if (remember) {
      try {
        if (choice === 'auto') localStorage.removeItem(key);
        else localStorage.setItem(key, choice);
      } catch {
        // Apply the choice to the running page.
      }
    }
    const lang = choice === 'auto' ? automatic : choice;
    document.documentElement.lang = lang;
    if (location.protocol !== 'file:' && location.href !== href(lang) && (!robot || remember)) {
      history.replaceState(history.state, '', href(lang));
    }
    return lang;
  }
  return { href, initial, select };
}

export function metadata(lang: Lang) {
  const home = 'https://matrix.gvaste.dev/';
  const url = home + (lang === 'es' ? 'es/' : '');
  const text = (copy: Record<Lang, string>) => copy[lang];
  const title = text({ en: 'Matrix BG | Interactive digital rain', es: 'Matrix BG | Lluvia digital interactiva' });
  const description = text({
    en: 'Make your own Matrix rain. Pick the characters, change how they fall and download the animation as an HTML file.',
    es: 'Armá tu propia lluvia de Matrix. Elegí los caracteres, cambiá cómo caen y descargá la animación en un archivo HTML.',
  });
  const alt = text({
    en: 'Matrix surrounded by streams of green characters on black.',
    es: 'Matrix entre columnas de caracteres verdes sobre fondo negro.',
  });
  const image = home + 'og.jpg';
  const tags = {
    description,
    'og:type': 'website',
    'og:site_name': 'Matrix',
    'og:locale': lang === 'es' ? 'es_AR' : 'en_US',
    'og:title': title,
    'og:description': description,
    'og:url': url,
    'og:image': image,
    'og:image:type': 'image/jpeg',
    'og:image:width': '1200',
    'og:image:height': '630',
    'og:image:alt': alt,
    'twitter:card': 'summary_large_image',
    'twitter:title': title,
    'twitter:description': description,
    'twitter:image': image,
    'twitter:image:alt': alt,
  };
  return { title, url, tags, home };
}

export function updateHead(lang: Lang) {
  const { title, url, tags } = metadata(lang);
  document.title = title;
  document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href = url;
  for (const [key, content] of Object.entries(tags)) {
    document.querySelector<HTMLMetaElement>(`meta[${key.startsWith('og:') ? 'property' : 'name'}="${key}"]`)!.content =
      content;
  }
}
