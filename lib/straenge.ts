/**
 * Die zwei Prüfstränge. „Komplett“: IDs aufsteigend ab Stand. „Aktuell“: nach „Aktualisiert“ ab Stand,
 * davor immer die fälligen Apps aus „Ausstehend“ (12 Wochen nach der Aktion).
 * Schnellprüfung: nur Seite und Lizenztexte, keine Bilder. Bilder lädt erst das Paket (Gelb/Rot).
 */
import { parseAppSeite, KeineH5PDatenFehler } from './app-seite';
import { HttpFehler, fetchLesen, mitDrosselung, type LesenOptionen } from './fetch-lesen';
import type { ListeZeile } from './liste';
import { appLink, pruefeApp, sammleKandidaten, type AppErgebnis, type LaufOptionen } from './lauf';
import { hatVerdacht } from './extremismus';
import { istAlarmCode, istFaellig, istOfflineCode, type Stand } from './stand';
import { leseZustand } from './aktionen';

export const PAKET_GROESSE = 40; // Obergrenze je Paket: Ziel (höchstens 30) plus fällige Altfälle

export type Strang = 'aktuell' | 'komplett' | 'komplettC';

export interface Uebersprungen {
  id: string;
  grund: string;
}
export interface Zeiger {
  komplett?: number;
  komplettC?: number;
  aktuell?: { iso: string; id: string };
}
/** Was nach einem Lauf bearbeitet werden muss; wird im Browser gespeichert. */
export interface Offen {
  strang: Strang;
  ids: string[]; // noch zu entscheidende Apps (Fällige zuerst)
  zeiger: Zeiger; // wird in den Stand geschrieben, sobald ids leer ist
  erstellt: string;
  zusammenfassung: string;
  /** Anzahl der in diesem Lauf geprüften Apps (geht beim Weiterschieben in den Zähler im Stand) */
  geprueft?: number;
}
export interface SchnellErgebnis {
  offen: Offen;
  apps: AppErgebnis[];
  uebersprungen: Uebersprungen[];
}

const leereZeile = (id: string): ListeZeile => ({ id, titel: '', typ: '', autor: '', veroeffentlicht: true, aktualisiertText: '', aktualisiert: null } as ListeZeile);

/** Einzelne ID: lesen, Unveröffentlichte/Fremdtypen überspringen. */
async function pruefeId(id: string, o: LaufOptionen): Promise<AppErgebnis | Uebersprungen> {
  const lo: LesenOptionen = { signal: o.signal, fetchImpl: o.fetchImpl };
  let html: string;
  try {
    html = await fetchLesen(appLink(id), lo);
  } catch (e) {
    if (e instanceof HttpFehler && (e.status === 404 || e.status === 403)) return { id, grund: 'nicht vorhanden' };
    throw e;
  }
  try {
    const s = parseAppSeite(html, id);
    if (!s.veroeffentlicht) return { id, grund: 'unveröffentlicht' };
  } catch (e) {
    if (e instanceof KeineH5PDatenFehler) return { id, grund: 'kein H5P-Inhalt' };
    throw e;
  }
  return pruefeApp(leereZeile(id), { ...o, bilder: false }, html);
}

const istUebersprungen = (x: AppErgebnis | Uebersprungen): x is Uebersprungen => 'grund' in x && !('medien' in x);
/**
 * „Komplett nur ©“ (0.14.0): nur Fälle, die sofort offline gehen (A1) – Verlag/Lehrwerk, Eigen-Lizenz-Anbieter
 * (Pixabay & Co., auch „vor 2019 möglich“), Bezahl-Anbieter/Wasserzeichen, Lizenz „C“ (Bild oder ganze App).
 * Nicht: NC/ND/GPL (B1) und „Pflichtangabe fehlt“. Extremismus-Verdacht kommt immer mit.
 */
export const C_REGELN = ['verlagOderLehrwerkMitOffenerLizenz', 'eigenLizenzAnbieterAlsQuelle', 'bezahlAnbieterOderWasserzeichen', 'pixabayVor2019Moeglich'];
export const istCopyrightFall = (a: AppErgebnis) =>
  a.status === 'ok' &&
  (a.metaBewertung?.vorschlag === 'A1' ||
    a.medien.some((m) => m.bewertung.befunde.some((b) => C_REGELN.includes(b.id) || (b.id === 'lizenzUnzulaessig' && m.medium.rechte.license === 'C'))));
export const brauchtKiC = (a: AppErgebnis) => istCopyrightFall(a) || hatVerdacht(a);

export const brauchtKi = (a: AppErgebnis) => a.status !== 'ok' || a.ampel === 'rot' || a.ampel === 'gelb' || !!a.mehrwertVerdacht || hatVerdacht(a);

/** Reihenfolge der Fälle: erst Alarm (Ex/E1 aus dem Stand, neue Extremismus-Treffer), dann fällige, dann der Rest. */
export function ordneIds(stand: Stand, faellig: string[], kiIds: string[], apps: AppErgebnis[]): string[] {
  const alarm = [...stand.ausstehend.filter((e) => istAlarmCode(e.code)).map((e) => e.id), ...apps.filter(hatVerdacht).map((a) => a.id)];
  const erste = [...new Set(alarm)];
  return [...erste, ...[...new Set([...faellig, ...kiIds])].filter((i) => !erste.includes(i))];
}
const alarmText = (stand: Stand, apps: AppErgebnis[]) => {
  const n = new Set([...stand.ausstehend.filter((e) => istAlarmCode(e.code)).map((e) => e.id), ...apps.filter(hatVerdacht).map((a) => a.id)]).size;
  return n ? ` · ⚠ ${n} ALARM (Extremismus-Verdacht bzw. Ex/E1) – steht ganz oben` : '';
};

export function faelligeIds(stand: Stand, heute = new Date()): string[] {
  return stand.ausstehend.filter((e) => istFaellig(e, heute)).map((e) => e.id);
}

/**
 * Fällige IDs plus Früherkennung: Apps mit Offline-Code (A1, A2, C1, B3, AX, BX, CX), deren Frist noch läuft,
 * die aber schon wieder veröffentlicht sind (kurzer Statusabruf je App). Fällige zuerst.
 */
export async function faelligOderWiederOnline(stand: Stand, o: LaufOptionen, heute = new Date()): Promise<string[]> {
  const faellig = faelligeIds(stand, heute);
  const offen = stand.ausstehend.filter((e) => !faellig.includes(e.id) && istOfflineCode(e.code));
  const wieder: string[] = [];
  for (const e of offen) {
    if (o.signal?.aborted) break;
    o.onFortschritt?.({ phase: 'apps', text: `Prüfe, ob offline genommene App ${e.id} wieder online ist …` });
    try {
      const z = await leseZustand(e.id, { signal: o.signal, fetchImpl: o.fetchImpl });
      if (z.vorhanden && z.veroeffentlicht) wieder.push(e.id);
    } catch (err) {
      if ((err as Error).name === 'AbortError' || (err as Error).name === 'LoginNoetigFehler') throw err;
    }
  }
  return [...faellig, ...wieder];
}

export const ZIEL_MIN = 1;
export const ZIEL_MAX = 30;
export const ZIEL_STANDARD = 5;
/** Sicherungen: so viele IDs höchstens pro Lauf, und so viele fehlende IDs in Folge gelten als „Ende erreicht“. */
const MAX_IDS_PRO_LAUF = 1500;
const ENDE_NACH_FEHLENDEN = 25;
export const begrenzeZiel = (n: number) => Math.min(ZIEL_MAX, Math.max(ZIEL_MIN, Math.round(n) || ZIEL_STANDARD));

/**
 * Komplett-Strang: IDs ab Stand+1 aufwärts, bis `ziel` Fälle für die manuelle Prüfung (Gelb/Rot/nicht lesbar) beisammen sind.
 * Grüne, unveröffentlichte und fehlende IDs zählen nicht mit. Der Zeiger endet bei der letzten vorhandenen ID.
 */
export async function schnellKomplett(stand: Stand, ziel: number, o: LaufOptionen, heute = new Date(), nurC = false): Promise<SchnellErgebnis> {
  ziel = begrenzeZiel(ziel);
  const start = nurC ? stand.komplettC : stand.komplett;
  const zaehlt = nurC ? brauchtKiC : brauchtKi;
  const von = start + 1;
  const faellig = await faelligOderWiederOnline(stand, o, heute);
  const apps: AppErgebnis[] = [];
  const skip: Uebersprungen[] = [];
  let ki = 0;
  let gesehen = 0;
  let fehlendInFolge = 0;
  let letzteVorhanden = start;
  let letzteBearbeitet = start;
  let naechste = von;
  while (ki < ziel && gesehen < MAX_IDS_PRO_LAUF && fehlendInFolge < ENDE_NACH_FEHLENDEN && !o.signal?.aborted) {
    const block = [String(naechste), String(naechste + 1)];
    const roh = await mitDrosselung(block, async (id) => {
      o.onFortschritt?.({ phase: 'apps', aktuell: Math.min(ki, ziel), gesamt: ziel, id, text: `${ki} von ${ziel} Fällen gefunden · ID ${id} (${gesehen} IDs gelesen)` });
      return pruefeId(id, o);
    }, { parallel: 2, pauseMs: o.pauseMs ?? 300, signal: o.signal });
    for (let i = 0; i < block.length; i++) {
      const x = roh[i];
      if (!x) return abschluss(); // abgebrochen
      if (ki >= ziel) break; // der zweite Treffer des Blocks wäre schon zu viel
      gesehen++;
      letzteBearbeitet = Number(block[i]);
      naechste = letzteBearbeitet + 1;
      if (istUebersprungen(x)) {
        skip.push(x);
        fehlendInFolge = x.grund === 'nicht vorhanden' ? fehlendInFolge + 1 : 0;
        if (x.grund !== 'nicht vorhanden') letzteVorhanden = letzteBearbeitet;
      } else {
        fehlendInFolge = 0;
        letzteVorhanden = letzteBearbeitet;
        apps.push(x);
        if (zaehlt(x)) ki++;
      }
    }
  }
  return abschluss();

  function abschluss(): SchnellErgebnis {
    const kiIds = apps.filter(zaehlt).map((a) => a.id);
    const ende = fehlendInFolge >= ENDE_NACH_FEHLENDEN;
    const zeigerBis = ende ? letzteVorhanden : letzteBearbeitet;
    return {
      apps,
      uebersprungen: skip,
      offen: {
        strang: nurC ? 'komplettC' : 'komplett',
        ids: ordneIds(stand, faellig, kiIds, apps),
        zeiger: nurC ? { komplettC: zeigerBis } : { komplett: zeigerBis },
        geprueft: apps.length,
        erstellt: heute.toISOString(),
        zusammenfassung: `${nurC ? 'Komplett nur ©' : 'Komplett'} ab ID ${von}: ${apps.length} geprüft (${apps.length - kiIds.length} ${nurC ? 'ohne ©-Fall' : 'grün'}), ${skip.length} übersprungen, ${kiIds.length} zur manuellen Prüfung, ${faellig.length} fällig${ende ? ' · Ende der IDs erreicht' : ''}${alarmText(stand, apps)}`,
      },
    };
  }
}

/** Aktuell-Strang: Apps ab Stand-Datum, älteste zuerst, bis `ziel` Fälle für die manuelle Prüfung beisammen sind. */
export async function schnellAktuell(stand: Stand, startDatum: Date | null, ziel: number, o: LaufOptionen, heute = new Date()): Promise<SchnellErgebnis> {
  ziel = begrenzeZiel(ziel);
  const ab = stand.aktuell ? new Date(stand.aktuell.iso) : startDatum;
  if (!ab) throw new Error('Für „Aktuell“ fehlt ein Startdatum (Stand ist leer).');
  const faellig = await faelligOderWiederOnline(stand, o, heute);
  const pending = new Set(stand.ausstehend.map((e) => e.id));
  const { zeilen } = await sammleKandidaten({ ...o, abDatum: ab, anzahl: 1_000_000 });
  const alle = zeilen.filter((z) => z.id !== stand.aktuell?.id && !pending.has(z.id)).reverse(); // älteste zuerst
  const apps: AppErgebnis[] = [];
  let ki = 0;
  for (let i = 0; i < alle.length && ki < ziel && !o.signal?.aborted; i += 2) {
    const block = alle.slice(i, i + 2);
    const roh = await mitDrosselung(block, async (z) => {
      o.onFortschritt?.({ phase: 'apps', aktuell: Math.min(ki, ziel), gesamt: ziel, id: z.id, text: `${ki} von ${ziel} Fällen gefunden · ${apps.length} von ${alle.length} Apps gelesen (ID ${z.id})` });
      return pruefeApp(z, { ...o, bilder: false });
    }, { parallel: 2, pauseMs: o.pauseMs ?? 300, signal: o.signal });
    for (const a of roh) {
      if (!a || ki >= ziel) break;
      apps.push(a);
      if (brauchtKi(a)) ki++;
    }
  }
  const kiIds = apps.filter(brauchtKi).map((a) => a.id);
  const letzte = apps.filter((a) => a.aktualisiert).sort((a, b) => a.aktualisiert!.getTime() - b.aktualisiert!.getTime()).pop();
  return {
    apps,
    uebersprungen: [],
    offen: {
      strang: 'aktuell',
      ids: ordneIds(stand, faellig, kiIds, apps),
      zeiger: letzte ? { aktuell: { iso: letzte.aktualisiert!.toISOString(), id: letzte.id } } : {},
      geprueft: apps.length,
      erstellt: heute.toISOString(),
      zusammenfassung: `Aktuell ab ${ab.toISOString().slice(0, 10)}: ${apps.length} geprüft (${apps.length - kiIds.length} grün), ${kiIds.length} zur manuellen Prüfung, ${faellig.length} fällig${apps.length === alle.length ? ' · Ende der Liste erreicht' : ''}${alarmText(stand, apps)}`,
    },
  };
}

/** Eine App vollständig für das KI-Paket: mit Bildern (Gelb/Rot). */
export async function pruefeVoll(id: string, o: LaufOptionen): Promise<AppErgebnis> {
  // Seite in pruefeApp laden lassen: dort wird ein Fehler (z. B. 404, App gelöscht) als „nicht lesbar“ verbucht, statt das ganze Paket abzubrechen.
  return pruefeApp(leereZeile(id), { ...o, bilder: true });
}
