import type { Medium, Rechte } from './typen';

const BILD_ENDUNGEN = /\.(png|jpe?g|gif|svg|webp)$/i;
const VIDEO_ENDUNGEN = /\.(mp4|webm|ogv|mov|m4v)$/i;
const AUDIO_ENDUNGEN = /\.(mp3|oga|wav|m4a|aac|flac|ogg)$/i;

type Obj = Record<string, unknown>;

const istObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown): string => (typeof x === 'string' ? x.trim() : typeof x === 'number' ? String(x) : '');

/** Rechte aus einem H5P-`metadata`-Objekt (Element-Ebene). */
export function rechteAusMetadata(m: unknown): Rechte {
  const o = istObj(m) ? m : {};
  const autoren = Array.isArray(o.authors)
    ? (o.authors as unknown[]).map((a) => (istObj(a) ? str(a.name) : '')).filter(Boolean)
    : [];
  return {
    license: str(o.license),
    version: str(o.licenseVersion),
    author: autoren.join(', '),
    source: str(o.source),
    title: str(o.title),
  };
}

/** Rechte aus einem H5P-`copyright`-Objekt (am Pfad). */
export function rechteAusCopyright(c: unknown): Rechte {
  const o = istObj(c) ? c : {};
  return {
    license: str(o.license),
    version: str(o.version),
    author: str(o.author),
    source: str(o.source),
    title: str(o.title),
  };
}

const libTyp = (lib: string): string => lib.split(/\s+/)[0] ?? '';

export function lizenzIstUnbekannt(l: string): boolean {
  return l === '' || l.toUpperCase() === 'U';
}

function klasseFuer(pfad: string, besitzerTyp: string): 'bild' | 'video' | 'audio' | null {
  if (besitzerTyp === 'H5P.Video') return 'video';
  if (besitzerTyp === 'H5P.Audio') return 'audio';
  if (BILD_ENDUNGEN.test(pfad)) return 'bild';
  if (VIDEO_ENDUNGEN.test(pfad)) return 'video';
  if (AUDIO_ENDUNGEN.test(pfad)) return 'audio';
  return null;
}

/**
 * Durchläuft die content.json rekursiv und liefert alle Medien samt Rechten.
 * Besitzer-Regel (Auftrag Abschnitt 5):
 *  - Besitzer H5P.Image → Rechte aus dessen `metadata`; `copyright` am Pfad ignorieren.
 *  - Jeder andere Besitzer → Rechte aus dem `copyright`-Objekt am Bild;
 *    die `metadata` des Besitzers gehört dem Inhaltstyp.
 */
export function findeMedien(content: unknown, wurzelLibrary = ''): Medium[] {
  const gefunden: Medium[] = [];
  const videoAudioSchon = new Set<Obj>();

  const gehe = (knoten: unknown, kette: Obj[]): void => {
    if (Array.isArray(knoten)) {
      for (const k of knoten) gehe(k, kette);
      return;
    }
    if (!istObj(knoten)) return;

    const pfad = str(knoten.path);
    if (pfad) {
      // Besitzer = nächster Vorfahre mit library
      let besitzer: Obj | undefined;
      for (let i = kette.length - 1; i >= 0; i--) {
        if (typeof kette[i].library === 'string') {
          besitzer = kette[i];
          break;
        }
      }
      const besitzerLibrary = besitzer ? str(besitzer.library) : '';
      const besitzerTyp = libTyp(besitzerLibrary);
      const externHost = /^https?:\/\//i.test(pfad) ? hostVon(pfad) : '';
      const klasse = externHost
        ? besitzerTyp === 'H5P.Audio'
          ? 'audio'
          : besitzerTyp === 'H5P.Video' || /youtu|vimeo/i.test(externHost)
            ? 'video'
            : null
        : klasseFuer(pfad, besitzerTyp);
      if (klasse && !(klasse !== 'bild' && besitzer && videoAudioSchon.has(besitzer))) {
        if (klasse !== 'bild' && besitzer) videoAudioSchon.add(besitzer);
        gefunden.push(baueMedium(klasse, pfad, besitzer, besitzerLibrary, besitzerTyp, knoten.copyright, externHost));
      }
    }
    const neueKette = [...kette, knoten];
    for (const v of Object.values(knoten)) {
      if (typeof v === 'object' && v !== null) gehe(v, neueKette);
    }
  };

  // Die content.json hat selbst keinen library-Eintrag: Hintergrundbilder o. Ä. gehören dem Inhaltstyp der App.
  gehe(content, wurzelLibrary ? [{ library: wurzelLibrary }] : []);
  return gefunden;
}

function hostVon(u: string): string {
  try {
    return new URL(u).hostname;
  } catch {
    return '';
  }
}

function baueMedium(
  klasse: 'bild' | 'video' | 'audio',
  pfad: string,
  besitzer: Obj | undefined,
  besitzerLibrary: string,
  besitzerTyp: string,
  copyright: unknown,
  externHost: string,
): Medium {
  const elementRechte = rechteAusMetadata(besitzer?.metadata);
  const bildRechte = rechteAusCopyright(copyright);
  const hinweise: string[] = [];
  let rechte: Rechte;
  let rechteQuelle: 'metadata' | 'copyright';

  const istBildElement = besitzerTyp === 'H5P.Image';
  // Video/Audio-Elemente tragen ihre Rechte in der metadata des Elements (Auftrag: „Lizenz aus metadata“),
  // Rückfall auf das copyright-Objekt, falls dort nichts steht.
  const istMedienElement = besitzerTyp === 'H5P.Video' || besitzerTyp === 'H5P.Audio';

  if (istBildElement || istMedienElement) {
    rechte = elementRechte;
    rechteQuelle = 'metadata';
    if (istMedienElement && lizenzIstUnbekannt(rechte.license) && !lizenzIstUnbekannt(bildRechte.license)) {
      rechte = bildRechte;
      rechteQuelle = 'copyright';
    } else if (!lizenzIstUnbekannt(bildRechte.license) && !gleicheAngabe(bildRechte, elementRechte)) {
      hinweise.push('Widerspruch zwischen Element- und Bildangabe');
    } else if (istBildElement && lizenzIstUnbekannt(elementRechte.license) && !lizenzIstUnbekannt(bildRechte.license)) {
      hinweise.push('Angabe nur am Bildpfad (copyright), nicht am Element');
    }
  } else {
    rechte = bildRechte;
    rechteQuelle = 'copyright';
    const elementHatLizenz = !lizenzIstUnbekannt(elementRechte.license);
    if (lizenzIstUnbekannt(bildRechte.license) && elementHatLizenz) {
      hinweise.push('Bild ohne eigene Lizenz, Element-Lizenz vorhanden');
    } else if (elementHatLizenz && !lizenzIstUnbekannt(bildRechte.license) && !gleicheAngabe(bildRechte, elementRechte)) {
      hinweise.push('Widerspruch zwischen Element- und Bildangabe');
    }
  }

  return {
    klasse,
    pfad,
    besitzerLibrary,
    besitzerTyp,
    rechteQuelle,
    rechte,
    elementRechte,
    bildRechte,
    externHost: externHost || undefined,
    hinweise,
  };
}

function gleicheAngabe(a: Rechte, b: Rechte): boolean {
  const n = (s: string) => s.trim().toLowerCase();
  return n(a.license) === n(b.license) && n(a.author) === n(b.author) && n(a.source) === n(b.source);
}
