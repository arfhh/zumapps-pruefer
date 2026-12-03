/**
 * Arbeitsstand in der Stand-App (Textcode, Format ZPS1). Nur das Nötigste, keine Namen, keine Mailadressen.
 *
 *   ZPS1
 *   KOMPLETT 160                     alle IDs bis 160 sind geprüft
 *   GEPRUEFT 2500 45                 Zähler: Apps geprüft im Strang Komplett / im Strang Aktuell (alle Admins)
 *   AKTUELL 2026-10-03T14:05:00Z:47351   Apps bis zu diesem „Aktualisiert“ (und dieser ID) sind geprüft, oder „AKTUELL -“
 *   AUSSTEHEND
 *   45663 A1 2026-10-06 1791354659   ID, Code, Datum der Aktion, „changed“-Stempel (Sekunden) nach der Aktion
 */
import { type LesenOptionen } from './fetch-lesen';
import { fehlermeldungen, holeFormular, sendeFormular } from './schreiben';
import { parseVersionsHinweis, type VersionsHinweis } from './version';
import { anbieterText, parseAnbieter, setzeAnbieterInBeschreibung, type AnbieterListe } from './anbieter';

export const FRIST_TAGE = 84; // 12 Wochen (A1, A2, B1, B2, B3, C1)
export const FRIST_TAGE_X = 56; // 8 Wochen (AX, BX, CX: ohne Korrektur wieder veröffentlicht)
/** Alarm-Codes (Extremismus): Ex = stiller Alarm (App bleibt online), E1 = offline, Beratung der Admins, E2 = löschen. Ohne Frist: immer „fällig“, stehen bei jedem Scan ganz oben. */
export const ALARM_CODES = ['EX', 'E1'];
export const istAlarmCode = (c: string) => ALARM_CODES.includes(c);
export const fristTage = (code: string) => (code.startsWith('E') ? 0 : code.endsWith('X') ? FRIST_TAGE_X : FRIST_TAGE);
export const CODES = ['A1', 'A2', 'A3', 'AX', 'B1', 'B2', 'B3', 'B4', 'BX', 'C1', 'C2', 'CX', 'EX', 'E1', 'E2'] as const;
/** Codes, bei denen die App offline genommen wird und offline bleiben soll */
export const OFFLINE_CODES = ['A1', 'A2', 'C1', 'B3', 'AX', 'BX', 'CX', 'E1'];
/** Lösch-Codes je Strang */
export const LOESCH_CODES = ['A3', 'B4', 'C2', 'E2'];
export const istOfflineCode = (c: string) => OFFLINE_CODES.includes(c);
export type Code = (typeof CODES)[number];

export interface StandEintrag {
  id: string;
  code: Code;
  datum: string; // YYYY-MM-DD
  stempel: number; // changed (Sekunden)
  /** Kurzer Grund (aus der Entscheidungs-JSON), ohne Namen. */
  notiz?: string;
}
export interface Stand {
  komplett: number;
  /** Strang „Komplett nur ©“ (0.14.0): eigene Position, nur Urheberrechtsfälle (A1) */
  komplettC: number;
  aktuell: { iso: string; id: string } | null;
  ausstehend: StandEintrag[];
  /** Zähler: wie viele Apps in den beiden Strängen schon geprüft wurden (alle Admins zusammen). */
  geprueft: { komplett: number; aktuell: number; komplettC: number };
}

export const leererStand = (): Stand => ({ komplett: 0, komplettC: 0, aktuell: null, ausstehend: [], geprueft: { komplett: 0, aktuell: 0, komplettC: 0 } });

export class StandFormatFehler extends Error {
  constructor(m: string) {
    super(m);
    this.name = 'StandFormatFehler';
  }
}
export class StandSchreibFehler extends Error {
  constructor(m: string) {
    super(m);
    this.name = 'StandSchreibFehler';
  }
}

export function parseStand(text: string): Stand {
  const z = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (z.some((l) => /^Format:\s*ZPS2$/.test(l))) return parseStandZps2(z);
  if (z[0] !== 'ZPS1') throw new StandFormatFehler('Stand-App enthält kein ZPS1/ZPS2-Format.');
  const s = leererStand();
  let inAus = false;
  for (const l of z.slice(1)) {
    let m: RegExpMatchArray | null;
    if (inAus) {
      m = l.match(/^(\d{1,9}) ((?:[ABC](?:[1-4]|X)|E[X12])) (\d{4}-\d{2}-\d{2}) (\d{1,12})$/);
      if (!m) throw new StandFormatFehler(`Ungültige Zeile unter AUSSTEHEND: ${l.slice(0, 60)}`);
      s.ausstehend.push({ id: m[1], code: m[2] as Code, datum: m[3], stempel: Number(m[4]) });
    } else if ((m = l.match(/^KOMPLETT (\d{1,9})$/))) s.komplett = Number(m[1]);
    else if ((m = l.match(/^AKTUELL (\S+):(\d{1,9})$/))) s.aktuell = { iso: m[1], id: m[2] };
    else if (l === 'AKTUELL -') s.aktuell = null;
    else if ((m = l.match(/^GEPRUEFT (\d{1,9}) (\d{1,9})$/))) s.geprueft = { ...s.geprueft, komplett: Number(m[1]), aktuell: Number(m[2]) };
    else if ((m = l.match(/^KOMPLETTC (\d{1,9}) (\d{1,9})$/))) { s.komplettC = Number(m[1]); s.geprueft.komplettC = Number(m[2]); }
    else if (l === 'AUSSTEHEND') inAus = true;
    // unbekannte Kopfzeilen (z. B. aus einer neueren Version) überspringen statt abbrechen (0.14.0)
    else continue;
  }
  return s;
}

export function serialisiereStand(s: Stand): string {
  const zeilen = ['ZPS1', `KOMPLETT ${s.komplett}`, s.aktuell ? `AKTUELL ${s.aktuell.iso}:${s.aktuell.id}` : 'AKTUELL -', `GEPRUEFT ${s.geprueft.komplett} ${s.geprueft.aktuell}`, ...(s.komplettC || s.geprueft.komplettC ? [`KOMPLETTC ${s.komplettC} ${s.geprueft.komplettC}`] : []), 'AUSSTEHEND'];
  for (const e of [...s.ausstehend].sort((a, b) => Number(a.id) - Number(b.id))) zeilen.push(`${e.id} ${e.code} ${e.datum} ${e.stempel}`);
  return zeilen.join('\n');
}


// ---------------------------------------------------------------------------------------------
// Format ZPS2: lesbar für Menschen, steht in der Aufgabenbeschreibung (Feld „text“) zwischen
// MARKE_START und MARKE_ENDE. Zwei Zeilen je App:
//   47905 | 1791383492 | 09.10.2026 · Bearbeitungsfrist: 04.12.2026 | B1
//      ↳ Feedback – Collage: Quelle nur creazilla.com, App-URL als Quelle angeben
// Beim Einlesen zählen nur ID, Stempel, Aktionsdatum, Code und Notiz; Frist und Maßnahme
// werden aus dem Code berechnet (Tippfehler dort schaden nicht).
// ---------------------------------------------------------------------------------------------
export const MARKE_START = '▼ STAND – wird von der Erweiterung geschrieben, bitte nicht von Hand ändern ▼';
export const MARKE_ENDE = '▲ ENDE STAND ▲';
const p2 = (n: number) => String(n).padStart(2, '0');
const deDatum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const deZeit = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
export const massnahme = (code: string) => (code === 'EX' ? 'Alarm – online' : code === 'E1' ? 'Alarm – offline' : istOfflineCode(code) ? 'Feedback – offline' : 'Feedback');
export const fristText = (e: StandEintrag) =>
  istAlarmCode(e.code) ? 'ALARM, keine Frist, steht immer oben' : istOfflineCode(e.code) ? `Offline bis ${deDatum(faelligAm(e))}, dann Löschung` : `Bearbeitungsfrist: ${deDatum(faelligAm(e))}`;
/** Notiz bereinigen: eine Zeile, kein Trennstrich, kein Sternchen (Lückentext). */
export const saubereNotiz = (t: string | undefined) => (t ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '/').replace(/\*/g, '').replace(/\s+/g, ' ').trim().slice(0, 500);
const sortiert = (s: Stand) => [...s.ausstehend].sort((a, b) => faelligAm(a).localeCompare(faelligAm(b)) || Number(a.id) - Number(b.id));

export interface StandZeile { kopf: string; id: string; rest: string; notiz: string }
function standZeilen(s: Stand): { kopf: string[]; eintraege: StandZeile[] } {
  const kopf = [
    'Format: ZPS2',
    `Komplettprüfung bis ID: ${s.komplett}`,
    `Aktuellprüfung bis: ${s.aktuell ? `${deZeit(s.aktuell.iso)} (ID ${s.aktuell.id}) [${s.aktuell.iso}]` : '–'}`,
    `Anzahl Komplettprüfung: ${s.geprueft.komplett}`,
    `Anzahl Aktuellprüfung: ${s.geprueft.aktuell}`,
    `©-Prüfung bis ID: ${s.komplettC}`,
    `Anzahl ©-Prüfung: ${s.geprueft.komplettC}`,
  ];
  const eintraege = sortiert(s).map((e) => ({
    kopf: '', id: e.id,
    rest: ` | ${e.stempel} | ${deDatum(e.datum)} · ${fristText(e)} | ${e.code}`,
    notiz: `${massnahme(e.code)} – ${saubereNotiz(e.notiz) || 'keine Notiz'}`,
  }));
  return { kopf, eintraege };
}

/** ZPS2 als reiner Text (Backup-Datei, Vergleich nach dem Speichern). */
export function standText(s: Stand): string {
  const { kopf, eintraege } = standZeilen(s);
  const z = [MARKE_START, ...kopf, '', `AUSSTEHEND (${eintraege.length}, nächste Frist zuerst):`];
  if (!eintraege.length) z.push('– keine –');
  for (const e of eintraege) z.push(`${e.id}${e.rest}`, `   ↳ ${e.notiz}`);
  z.push(MARKE_ENDE);
  return z.join('\n');
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** ZPS2 als HTML für die Aufgabenbeschreibung; die ID ist ein Link auf die App. */
export function standHtml(s: Stand): string {
  const { kopf, eintraege } = standZeilen(s);
  const liste = eintraege.length
    ? eintraege.map((e) => `<a href="https://apps.zum.de/apps/${e.id}" target="_blank">${e.id}</a>${esc(e.rest)}<br>&nbsp;&nbsp;&nbsp;↳ ${esc(e.notiz)}`).join('<br>')
    : '– keine –';
  return `<p><strong>${esc(MARKE_START)}</strong></p><p>${kopf.map(esc).join('<br>')}</p><p><strong>AUSSTEHEND (${eintraege.length}, nächste Frist zuerst):</strong><br>${liste}</p><p><strong>${esc(MARKE_ENDE)}</strong></p>`;
}

function parseStandZps2(z: string[]): Stand {
  const s = leererStand();
  let letzter: StandEintrag | null = null;
  for (const l of z) {
    let m: RegExpMatchArray | null;
    if ((m = l.match(/^(\d{1,9})\s*\|\s*(\d{1,12})\s*\|\s*(\d{2})\.(\d{2})\.(\d{4}).*\|\s*((?:[ABC](?:[1-4]|X)|E[X12]))$/))) {
      letzter = { id: m[1], code: m[6] as Code, datum: `${m[5]}-${m[4]}-${m[3]}`, stempel: Number(m[2]) };
      s.ausstehend.push(letzter);
    } else if ((m = l.match(/^↳\s*(.*)$/))) {
      if (!letzter) throw new StandFormatFehler(`Notiz ohne App davor: ${l.slice(0, 60)}`);
      const n = m[1].replace(/^(Mail|Feedback|Alarm)( – (?:offline|online))? – /, '').trim();
      if (n && n !== 'keine Notiz') letzter.notiz = n;
    } else if ((m = l.match(/^Komplettprüfung bis ID:\s*(\d{1,9})$/))) s.komplett = Number(m[1]);
    else if ((m = l.match(/^Aktuellprüfung bis:.*\(ID (\d{1,9})\)\s*\[([^\]]+)\]$/))) s.aktuell = { iso: m[2], id: m[1] };
    else if (/^Aktuellprüfung bis:\s*[–-]$/.test(l)) s.aktuell = null;
    else if ((m = l.match(/^Anzahl Komplettprüfung:\s*(\d{1,9})$/))) s.geprueft.komplett = Number(m[1]);
    else if ((m = l.match(/^Anzahl Aktuellprüfung:\s*(\d{1,9})$/))) s.geprueft.aktuell = Number(m[1]);
    else if ((m = l.match(/^©-Prüfung bis ID:\s*(\d{1,9})$/))) s.komplettC = Number(m[1]);
    else if ((m = l.match(/^Anzahl ©-Prüfung:\s*(\d{1,9})$/))) s.geprueft.komplettC = Number(m[1]);
    else if (/^(Format: ZPS2|AUSSTEHEND\b.*|– keine –|▼ STAND.*|▲ ENDE STAND.*)$/.test(l)) continue;
    // unbekannte Kopfzeilen (z. B. aus einer neueren Version) überspringen statt abbrechen (0.14.0)
    else continue;
  }
  return s;
}

/** Stand-Bereich (zwischen den Marken) aus dem HTML der Aufgabenbeschreibung als Text, oder null. */
export function standAusBeschreibung(html: string): string | null {
  const t = htmlZuText(html);
  // Nur eine Zeile, die MIT „▼ STAND“ beginnt, ist die Marke (im Einleitungstext darf „▼ STAND“ erwähnt werden).
  const m = /(^|\n)[ \t\u00a0]*▼ STAND/.exec(t);
  if (!m) return null;
  const a = m.index + m[1].length;
  const b = t.indexOf(MARKE_ENDE, a);
  return t.slice(a, b < 0 ? undefined : b + MARKE_ENDE.length);
}

/** Ersetzt den Stand-Bereich in der Aufgabenbeschreibung; der Text der Admins davor bleibt unverändert. */
export function setzeStandInBeschreibung(html: string, s: Stand): string {
  // Marke = „▼ STAND“ direkt am Anfang eines Absatzes oder nach einem Zeilenumbruch (ggf. fett).
  const m = /(<p\b[^>]*>|<br\s*\/?>)(\s|&nbsp;|<strong>|<b>)*▼ STAND/i.exec(html);
  if (!m) return html + standHtml(s);
  const kopf = html.slice(0, m.index);
  return (m[1].toLowerCase().startsWith('<br') ? kopf + '</p>' : kopf) + standHtml(s);
}

export function htmlZuText(h: string): string {
  const d = new DOMParser().parseFromString(h.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*<p>/gi, '\n'), 'text/html');
  return (d.body.textContent ?? '').replace(/ /g, ' ');
}

export const heuteIso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const faelligAm = (e: StandEintrag): string => heuteIso(new Date(new Date(e.datum + 'T12:00:00').getTime() + fristTage(e.code) * 86400000));
export const istFaellig = (e: StandEintrag, heute = new Date()): boolean => faelligAm(e) <= heuteIso(heute);

const K = 'field_h5p[0][h5p_content][parameters]';
const FORM = 'node-h5p-edit-form';
const editUrl = (id: string) => `https://my.apps.zum.de/apps/${id}/edit`;

export async function leseStand(standId: string, o: LesenOptionen = {}): Promise<Stand> {
  return (await leseStandApp(standId, o)).stand;
}

/** Stand und Anbieterlisten in einem Abruf. anbieter = null, wenn die Stand-App noch keine Liste hat. */
export async function leseStandApp(standId: string, o: LesenOptionen = {}): Promise<{ stand: Stand; anbieter: AnbieterListe | null; version: VersionsHinweis }> {
  const { form } = await holeFormular(editUrl(standId), FORM, o);
  const feld = form.querySelector<HTMLInputElement>(`[name="${K}"]`);
  if (!feld) throw new StandFormatFehler('Die angegebene App ist keine H5P-App (Parameterfeld fehlt).');
  const p = JSON.parse(feld.value);
  const text = typeof p?.params?.text === 'string' ? htmlZuText(p.params.text) : '';
  return { stand: standAusParams(p), anbieter: parseAnbieter(text), version: parseVersionsHinweis(text) };
}

/**
 * Anbieterlisten ändern (Lesen-Ändern-Schreiben wie beim Stand). Fehlt die Liste noch, wird `vorlage` als Ausgang genommen.
 * Der Stand-Block bleibt unverändert (die Listen stehen davor).
 */
export async function aendereAnbieter(standId: string, vorlage: AnbieterListe, aendere: (l: AnbieterListe) => void, o: { signal?: AbortSignal; fetchImpl?: typeof fetch; versuche?: number } = {}): Promise<AnbieterListe> {
  const lo: LesenOptionen = { signal: o.signal, fetchImpl: o.fetchImpl };
  let letzter = '';
  for (let v = 1; v <= (o.versuche ?? 3); v++) {
    const { form, action } = await holeFormular(editUrl(standId), FORM, lo);
    const fd = new FormData(form);
    const roh = JSON.parse(String(fd.get(K)));
    const html = typeof roh.params?.text === 'string' ? roh.params.text : '';
    const standVorher = standText(standAusParams(roh));
    const liste = parseAnbieter(htmlZuText(html)) ?? { ...vorlage, eintraege: vorlage.eintraege.map((e) => ({ ...e })), warnungen: [], quelle: 'stand-app' as const };
    aendere(liste);
    const soll = anbieterText(liste);
    roh.params.text = setzeAnbieterInBeschreibung(html, liste);
    fd.set(K, JSON.stringify(roh));
    fd.set('op', 'Speichern');
    const r = await sendeFormular(action, fd, o);
    const k = await leseStandApp(standId, lo).catch(() => null);
    if (k?.anbieter && anbieterText(k.anbieter) === soll && standText(k.stand) === standVorher) return k.anbieter;
    letzter = fehlermeldungen(r.html).join(' / ') || `Antwort ${r.status}, Liste danach abweichend`;
  }
  throw new StandSchreibFehler(`Anbieterliste konnte nicht gespeichert werden (${letzter}). Bitte erneut versuchen.`);
}

/** Liest den Stand: zuerst ZPS2 in der Aufgabenbeschreibung, sonst (Umstellung) ZPS1 in der Lücken-Frage. */
function standAusParams(p: any): Stand {
  const t = typeof p?.params?.text === 'string' ? standAusBeschreibung(p.params.text) : null;
  if (t) return parseStand(t);
  const q = p?.params?.questions?.[0];
  if (typeof q !== 'string') throw new StandFormatFehler('Die Stand-App hat keinen Stand (weder oben in der Beschreibung noch als Textcode).');
  return parseStand(htmlZuText(q));
}

const HINWEIS_FRAGE = '<p>Der Arbeitsstand steht oben in der Aufgabenbeschreibung (Format ZPS2).</p>';

/**
 * Lesen-Ändern-Schreiben: liest die Stand-App unmittelbar vor dem Speichern frisch,
 * wendet `aendere` darauf an, speichert und liest zur Kontrolle neu. Drupal verwirft zusätzlich
 * veraltete Formulare (Feld „changed“); dann wird bis zu zweimal neu versucht.
 */
export async function aendereStand(standId: string, aendere: (s: Stand) => void, o: { signal?: AbortSignal; fetchImpl?: typeof fetch; versuche?: number } = {}): Promise<Stand> {
  const lo: LesenOptionen = { signal: o.signal, fetchImpl: o.fetchImpl };
  const maxV = o.versuche ?? 3;
  let letzter = '';
  for (let v = 1; v <= maxV; v++) {
    const { form, action } = await holeFormular(editUrl(standId), FORM, lo);
    const fd = new FormData(form);
    const roh = JSON.parse(String(fd.get(K)));
    const stand = standAusParams(roh);
    aendere(stand);
    const neuText = standText(stand);
    roh.params.text = setzeStandInBeschreibung(typeof roh.params.text === 'string' ? roh.params.text : '', stand);
    roh.params.questions = [HINWEIS_FRAGE];
    fd.set(K, JSON.stringify(roh));
    fd.set('op', 'Speichern');
    const r = await sendeFormular(action, fd, o);
    const kontrolle = await leseStand(standId, lo).catch(() => null);
    if (kontrolle && standText(kontrolle) === neuText) return kontrolle;
    letzter = fehlermeldungen(r.html).join(' / ') || `Antwort ${r.status}, Stand danach abweichend`;
  }
  throw new StandSchreibFehler(`Stand konnte nicht gespeichert werden (${letzter}). Bitte erneut versuchen.`);
}

