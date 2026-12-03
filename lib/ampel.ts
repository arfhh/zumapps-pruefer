import { lizenzIstUnbekannt } from './bilder';
import type { Ampel, Befund, Bewertung, Medium, Regeln, Rechte } from './typen';

const RANG: Record<Ampel, number> = { gruen: 0, gelb: 1, rot: 2 };

export function schlechtere(a: Ampel, b: Ampel): Ampel {
  return RANG[a] >= RANG[b] ? a : b;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Begriff als eigenständiges Wort (links Buchstabengrenze, rechts Buchstabengrenze; Ziffern erlaubt). */
function enthaeltWort(text: string, begriff: string): boolean {
  const t = text.toLowerCase();
  const re = new RegExp(`(^|[^a-zäöüß])${esc(begriff.toLowerCase())}($|[^a-zäöüß])`, 'i');
  return re.test(t);
}

/** Verlags-Begriffe: Teilzeichenkette genügt (bibox2.westermann.de), kurze Begriffe als Wort. */
function enthaeltTeil(text: string, begriff: string): boolean {
  const b = begriff.toLowerCase();
  return b.length >= 5 ? text.toLowerCase().includes(b) : enthaeltWort(text, b);
}

export function lizenzSchluessel(r: Rechte): string {
  return r.license === 'PD' ? `PD ${r.version}`.trim() : r.license;
}

function versionNoetig(lizenz: string): boolean {
  return /^CC BY/i.test(lizenz) || lizenz === 'PD';
}

function alsUrl(s: string): URL | null {
  const t = s.trim();
  if (!t || /\s/.test(t)) return null;
  try {
    if (/^https?:\/\//i.test(t)) return new URL(t);
    if (/^[\w-]+(\.[\w-]+)*\.[a-z]{2,6}(\/|$)/i.test(t)) return new URL('https://' + t);
  } catch {
    /* kein Link */
  }
  return null;
}

/** Quelle führt direkt auf die Bilddatei (…/bild.jpg, Wikimedia „Datei:“/„File:“): das Medium ist eindeutig zuordenbar. */
export function zeigtAufBilddatei(url: URL, regeln: Regeln): boolean {
  const endungen = regeln.quelleNichtNachvollziehbar.bildDateiEndungen ?? ['jpg', 'jpeg', 'png', 'gif', 'svg', 'webp'];
  let pfad = url.pathname;
  let hash = url.hash;
  try {
    pfad = decodeURIComponent(pfad);
    hash = decodeURIComponent(hash);
  } catch {
    /* unverändert lassen */
  }
  const ext = (t: string) => new RegExp(`\\.(${endungen.join('|')})$`, 'i').test(t.trim());
  return ext(pfad) || ext(hash) || /\/(datei|file|image|bild):[^/]+/i.test(pfad + hash) || /media\/(datei|file):/i.test(hash);
}

const EIGENE_APP = /(^|\/\/)apps\.zum\.de\/apps\/\d+/i;

/** Grenze für Pixabay-Bild-IDs: darunter wahrscheinlich vor dem 01.01.2019 hochgeladen (bewusst vorsichtig gewählt). */
export const PIXABAY_GRENZE_ID = 3_800_000;

/** Bild-ID aus einer Pixabay-Detailseite (…/photos/name-267948/), sonst null. */
export function pixabayId(url: URL | null | undefined): number | null {
  if (!url || !/(^|\.)pixabay\.com$/i.test(url.hostname)) return null;
  const m = url.pathname.match(/-(\d+)\/?$/);
  return m ? Number(m[1]) : null;
}

export function istKiAutor(autor: string, regeln: Regeln): boolean {
  return regeln.kiHinweis.autorMuster.some((m) => enthaeltWort(autor, m));
}

function hostPasst(host: string, schluessel: string): boolean {
  return host === schluessel || host.endsWith('.' + schluessel);
}

export interface BewertungsKontext {
  /** reserviert für spätere Erweiterungen */
  [k: string]: unknown;
}

/** Eine Ampel je Medium, mit Begründung als Klartext (Regel-ID + Satz). */
export function bewerteMedium(m: Medium, regeln: Regeln): Bewertung {
  const befunde: Befund[] = [];
  const hinweise: string[] = [...m.hinweise.filter((h) => !h.startsWith('Bild ohne eigene Lizenz'))];
  const add = (ampel: Ampel, id: string, text: string) => befunde.push({ ampel, id, text });

  // Eingebettetes Fremdvideo (z. B. YouTube): keine eigenen Angaben nötig
  if (m.externHost) {
    hinweise.push(`Einbettung von ${m.externHost}: keine eigenen Angaben nötig`);
    add('gruen', 'externeEinbettung', `Eingebettet von ${m.externHost}, keine eigenen Angaben nötig.`);
    return fertig(befunde, hinweise);
  }

  const elementFallback = m.hinweise.some((h) => h.startsWith('Bild ohne eigene Lizenz'));
  const r = elementFallback && m.elementRechte ? m.elementRechte : m.rechte;
  const lizenz = lizenzSchluessel(r);
  const alles = `${r.author} ${r.source} ${r.title}`;
  const url = alsUrl(r.source);
  const host = url ? url.hostname.toLowerCase().replace(/^www\./, '') : '';
  // KI-Bild: KI-Werkzeug als Autor ODER privater Chat-Link als Quelle (Person hat das Bild im Chat erzeugt)
  const chatQuelle = !!url && regeln.quelleNichtNachvollziehbar.privateChatLinks.some((p) => (url.hostname + url.pathname).toLowerCase().includes(p.toLowerCase()));
  const ki = istKiAutor(r.author, regeln) || chatQuelle;
  const eigeneApp = EIGENE_APP.test(r.source);

  // Lizenz am Besitzer-Element statt am Bild: gleich behandeln wie ein Bild mit eigenen Angaben, wenn das Element
  // eine offene Lizenz, einen Autor und eine Quelle als Link hat (Maßstab: der Link muss zum Bild führen).
  // Fehlt etwas davon, bleibt es Gelb. Verlags-/Anbieterregeln und die Quellenprüfung unten greifen weiterhin.
  const autor = r.author.trim();
  const elementOk = elementFallback && /^(CC|PD)/i.test(lizenz) && !!autor && !/^(https?:\/\/|www\.)/i.test(autor) && !/^(unbekannt|unknown|anonym|\?|-)$/i.test(autor) && !!url;
  if (elementFallback && !elementOk) {
    add('gelb', 'bildOhneEigeneLizenzElementLizenzVorhanden', 'Bild ohne eigene Lizenz, Element-Lizenz vorhanden: bitte Bild und Angaben ansehen.');
  } else if (elementOk) {
    hinweise.push('Lizenz am Element (Autor, Quellenlink): gilt nur, wenn der Link zum Bild führt.');
  }

  // ---- Rot ----
  const verlag = regeln.verlageUndPlattformen.find((v) => enthaeltTeil(alles, v));
  const offen = /^(CC|PD)/i.test(lizenz);
  if (verlag && offen) {
    const lv = [lizenz, lizenz.startsWith('PD') ? '' : r.version].filter(Boolean).join(' ');
    add('rot', 'verlagOderLehrwerkMitOffenerLizenz', `Verdächtig: Verlag/Lehrwerk („${verlag}“) als Urheber oder Quelle zusammen mit offener Lizenz (${lv}).`);
  }
  const eigen = regeln.eigenLizenzAnbieter.find((a) => (host && hostPasst(host, a + '.com')) || (host && host.includes(a)) || enthaeltWort(r.author, a) || enthaeltWort(r.source, a));
  if (eigen) {
    const pid = eigen === 'pixabay' ? pixabayId(url) : null;
    if (pid !== null && pid < PIXABAY_GRENZE_ID) {
      // Pixabay vor dem 01.01.2019 = CC0. Die Bild-ID wächst mit der Zeit; unter der Grenze ist ein Upload vor 2019 wahrscheinlich.
      add('gelb', 'pixabayVor2019Moeglich', `Pixabay-Bild (ID ${pid}): vermutlich vor dem 01.01.2019 hochgeladen, dann CC0. Datum auf der Pixabay-Seite prüfen: CC0/PD ist dann korrekt, andere CC-Angabe = B1.`);
    } else {
      add('rot', 'eigenLizenzAnbieterAlsQuelle', `Quelle/Urheber ${eigen}: Eigen-Lizenz, keine OER-Lizenz, laut ZUM-Apps nicht zulässig (egal, welche Lizenz angegeben ist; Pixabay vor 2019 ausgenommen).`);
    }
  }
  const bezahl = regeln.bezahlAnbieter.find((a) => alles.toLowerCase().includes(a));
  if (bezahl) {
    add('rot', 'bezahlAnbieterOderWasserzeichen', `Verdächtig: Bezahl-Bildanbieter („${bezahl}“) in Autor/Quelle/Titel.`);
  }
  {
    const unzul = regeln.lizenzenUnzulaessig.includes(r.license) || /^CC BY-(NC|ND)/i.test(r.license);
    if (unzul) {
      add('rot', 'lizenzUnzulaessig', `Lizenz „${r.license}${r.version ? ' ' + r.version : ''}“ ist laut ZUM-Apps nicht zulässig (NC/ND, GNU GPL oder Urheberrecht).`);
    } else if (lizenzIstUnbekannt(r.license) && !elementFallback) {
      add('rot', 'pflichtangabeFehltInVeroeffentlichterApp', 'Pflichtangabe fehlt: Lizenz unbekannt („U“ oder leer) in einer veröffentlichten App.');
    }
  }
  if (!lizenzIstUnbekannt(r.license) && versionNoetig(r.license) && !r.version) {
    add('rot', 'pflichtangabeFehltInVeroeffentlichterApp', `Pflichtangabe fehlt: Lizenzversion zu „${r.license}“.`);
  }
  if (!r.author && !elementFallback) {
    add('rot', 'pflichtangabeFehltInVeroeffentlichterApp', 'Pflichtangabe fehlt: Autor/Autorin.');
  }

  // ---- Gelb ----
  if (r.author) {
    const lc = r.author.toLowerCase();
    // Nur echte Links: „A.Spielhoff“ ist ein Name, keine Adresse
    const unbekannt = /^(unbekannt|unknown|anonym|anonymous|\?|-)$/i.test(lc);
    // Historische, gemeinfreie Werke (anonymer Stich, alte Karikatur): „Unbekannt“ ist dort die richtige Angabe,
    // wenn die Lizenz PD ist und die Quelle auf eine Dateiseite oder Bilddatei führt.
    const dateiQuelle = /(Datei:|File:|\/media\/|\.(jpe?g|png|svg|gif|webp|tiff?)([?#]|$))/i.test(r.source.trim());
    if (unbekannt && /^PD/i.test(lizenz) && dateiQuelle) {
      hinweise.push('Gemeinfrei mit Autor „unbekannt“ und Quelle auf der Dateiseite: bei historischen Werken korrekt (Alter des Werks prüfen).');
    } else if (/^(https?:\/\/|www\.)/i.test(lc) || unbekannt) {
      add('gelb', 'autorNurUrlOderUnbekannt', `Autor nur als URL oder „unbekannt“ angegeben („${r.author}“).`);
    }
  }
  const src = r.source.trim();
  if (!src) {
    if (ki) hinweise.push('KI-Bild ohne Quellenangabe');
    else add('gelb', 'quelleFehltOderNichtNachvollziehbar', 'Keine wieder aufrufbare Quelle angegeben: ein Medium muss einer Quelle zugeordnet sein (Link zur Datei oder Seite des Mediums, bei eigenen Werken die ZUMApps-URL).');
  } else if (!ki) {
    if (regeln.quelleNichtNachvollziehbar.wortlisteQuelle.includes(src.toLowerCase())) {
      add('gelb', 'quelleFehltOderNichtNachvollziehbar', `Quelle nicht nachvollziehbar („${src}“).`);
    } else if (!url) {
      add('gelb', 'quelleFehltOderNichtNachvollziehbar', `Quelle ist kein Link („${src}“); Direktlink auf die Bildseite fehlt.`);
    } else {
      const roh = (url.hostname + url.pathname + url.search).toLowerCase();
      const chat = regeln.quelleNichtNachvollziehbar.privateChatLinks.find((p) => roh.includes(p.toLowerCase()));
      if (chat) {
        add('gelb', 'quelleFehltOderNichtNachvollziehbar', 'Quelle ist ein privater Chat-Link, nicht nachvollziehbar.');
      } else if ((regeln.quelleNichtNachvollziehbar.suchmaschinen ?? []).some((x) => host.includes(x.toLowerCase()))) {
        add('gelb', 'quelleFehltOderNichtNachvollziehbar', `Quelle ist eine Suchmaschine/Suchergebnis (${url.hostname}), keine Quelle des Mediums.`);
      } else if (regeln.quelleNichtNachvollziehbar.nurStartseite && (url.pathname === '/' || url.pathname === '') && !url.search && !url.hash) {
        add('gelb', 'quelleFehltOderNichtNachvollziehbar', `Quelle verweist nur auf die Startseite (${url.hostname}): damit lässt sich das Medium nicht zuordnen. Die Quelle muss das Medium wieder auffindbar machen.`);
      } else if (zeigtAufBilddatei(url, regeln)) {
        hinweise.push('Quelle führt direkt auf die Bilddatei: das Medium ist zuordenbar.');
      }
    }
  }
  // Anbieter-Abgleich
  if (host) {
    for (const [schluessel, text] of Object.entries(regeln.offeneQuellen)) {
      if (hostPasst(host, schluessel)) {
        if ((schluessel === 'pxhere.com' || /^CC0\b|muss CC0|nur CC0/i.test(text)) && !/^(CC0 1\.0|PD CC0 1\.0)$/.test(lizenz)) {
          add('gelb', 'lizenzPasstNichtZumAnbieter', `Quelle ${schluessel} (laut Anbieterliste CC0), aber Lizenz „${lizenz}“ statt CC0 1.0.`);
        } else {
          hinweise.push(`${host}: ${text}`);
        }
        break;
      }
    }
  }

  // ---- Grün ----
  if (ki) {
    hinweise.push(regeln.kiHinweis.hinweis);
    if (!befunde.some((b) => b.ampel !== 'gruen')) {
      add('gruen', 'kiBildMitHinweis', `KI-Bild (${chatQuelle ? 'Quelle: privater Chat-Link' : `Autor „${r.author}“`}): in Ordnung. Ideal CC0 und Quelle = Link der eigenen App.`);
    }
  } else if (!befunde.some((b) => b.ampel !== 'gruen')) {
    if (eigeneApp) add('gruen', 'eigenesWerkMitAppLink', 'Eigenes Werk: Autorenangabe und Link der eigenen App als Quelle.');
    else add('gruen', 'vollstaendigeAngabenMitDirektlink', 'Autor, Lizenz, Version und Quelle als Link vorhanden.');
  }
  return fertig(befunde, hinweise);
}

function fertig(befunde: Befund[], hinweise: string[]): Bewertung {
  befunde.sort((a, b) => RANG[b.ampel] - RANG[a.ampel]);
  let ampel: Ampel = 'gruen';
  for (const b of befunde) ampel = schlechtere(ampel, b.ampel);
  return { ampel, befunde, hinweise };
}

/** App-Ampel = schlechteste Bild-Ampel. */
export function appAmpel(bewertungen: Bewertung[]): Ampel | null {
  if (bewertungen.length === 0) return null;
  return bewertungen.reduce<Ampel>((a, b) => schlechtere(a, b.ampel), 'gruen');
}
