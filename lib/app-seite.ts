import { metadatenAus, type AppMetadaten } from './metadaten';

export interface AppSeite {
  metadaten: AppMetadaten;
  titel: string;
  library: string;
  content: unknown;
  fach: string;
  schulstufe: string;
  tags: string;
  veroeffentlicht: boolean;
}

export class KeineH5PDatenFehler extends Error {
  constructor(grund: string) {
    super(grund);
    this.name = 'KeineH5PDatenFehler';
  }
}

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Wert zu einem Beschriftungs-Blatt (ohne Kinder): steht im Elternelement. */
function seitenleiste(doc: Document, bezeichnung: RegExp): string {
  // Die Admin-Werkzeugleiste enthält gleichnamige Menüpunkte („Fach“, „Tags“ …): ausschließen.
  const alle = Array.from(doc.querySelectorAll('body *')).filter((e) => {
    const c = e.closest('[class*="toolbar"], nav, .menu, .tabs, header'); // Achtung: <body> trägt selbst „toolbar-…“-Klassen
    return !c || c === doc.body || c === doc.documentElement;
  });
  for (const el of alle) {
    if (el.children.length) continue;
    const t = norm(el.textContent).replace(/:$/, '');
    if (!bezeichnung.test(t)) continue;
    const eltern = el.parentElement;
    if (!eltern) continue;
    const gesamt = norm(eltern.textContent);
    const wert = norm(gesamt.slice(gesamt.indexOf(norm(el.textContent)) + norm(el.textContent).length)).replace(/^:\s*/, '');
    if (wert) return wert;
  }
  return '';
}

export function parseAppSeite(html: string, id: string): AppSeite {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const skript = doc.querySelector('script[data-drupal-selector="drupal-settings-json"]');
  if (!skript?.textContent) throw new KeineH5PDatenFehler('keine H5P-Daten (drupal-settings-json fehlt)');
  let settings: any;
  try {
    settings = JSON.parse(skript.textContent);
  } catch {
    throw new KeineH5PDatenFehler('keine H5P-Daten (drupal-settings-json nicht lesbar)');
  }
  const integration = settings?.h5p?.H5PIntegration ?? settings?.H5PIntegration;
  const contents = integration?.contents;
  if (!contents || typeof contents !== 'object') throw new KeineH5PDatenFehler('keine H5P-Daten (contents fehlt)');
  const eintrag = contents[`cid-${id}`] ?? Object.values(contents)[0];
  if (!eintrag) throw new KeineH5PDatenFehler('keine H5P-Daten (kein Inhalt)');
  const e = eintrag as { library?: string; jsonContent?: string; metadata?: unknown };
  let content: unknown = null;
  try {
    content = typeof e.jsonContent === 'string' ? JSON.parse(e.jsonContent) : e.jsonContent ?? null;
  } catch {
    throw new KeineH5PDatenFehler('keine H5P-Daten (jsonContent nicht lesbar)');
  }
  if (content === null) throw new KeineH5PDatenFehler('keine H5P-Daten (jsonContent leer)');

  const h1 = doc.querySelector('h1');
  let titel = norm(h1?.textContent);
  if (!titel) titel = norm(doc.title).split('|')[0].trim();

  const article = doc.querySelector('article.node');
  const veroeffentlicht = !(article?.classList.contains('node--unpublished'));
  return {
    metadaten: metadatenAus(e.metadata),
    veroeffentlicht,
    titel,
    library: String(e.library ?? ''),
    content,
    fach: seitenleiste(doc, /^fach$/i),
    schulstufe: seitenleiste(doc, /^schulstufe$/i),
    tags: seitenleiste(doc, /^tags?$/i),
  };
}
