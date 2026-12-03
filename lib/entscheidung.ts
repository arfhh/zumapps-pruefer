/**
 * Entscheidungs-JSON (aus Cowork) → Plan → Ausführung.
 * Das JSON gilt als nicht vertrauenswürdig: Es wird streng geprüft, nur IDs aus dem aktuellen Paket sind erlaubt,
 * Aktionen ergeben sich allein aus dem Code (feste Liste), Löschen hat zusätzliche Schutzbedingungen.
 */
import { AktionFehler, leseZustand, loescheApp, offlineNehmen, onlineNehmen, type AppZustand } from './aktionen';
import { pruefeEintrag, type AnbieterEintrag } from './anbieter';
import { CODES, LOESCH_CODES, istOfflineCode, aendereStand, heuteIso, istFaellig, saubereNotiz, type Code, type Stand, type StandEintrag } from './stand';

export const SCHEMA = 'zps-entscheidung-1';
export const MAX_EINTRAEGE = 50;
export type EntscheidungsCode = Code | 'OK';
export const ENTSCHEIDUNGSCODES: EntscheidungsCode[] = ['OK', ...CODES];

export interface Entscheidung {
  id: string;
  code: EntscheidungsCode;
  notiz?: string;
  /** Feedback-Text (reiner Text, Absätze mit Leerzeile), wird als Kommentar unter die App gesetzt */
  feedback?: string;
}
export const MAX_FEEDBACK = 4000;
/** Feedback bei allen Codes außer Löschen; bei OK nur sinnvoll, wenn die App offline war („darf wieder veröffentlicht werden“). */
export const FEEDBACK_CODES: EntscheidungsCode[] = ['OK', 'A1', 'A2', 'AX', 'B1', 'B2', 'B3', 'BX', 'C1', 'CX'];
export interface EntscheidungsJson {
  schema: typeof SCHEMA;
  paket: string;
  entscheidungen: Entscheidung[];
  /** Vorschläge der KI für die Anbieterlisten; werden erst nach Bestätigung in die Stand-App geschrieben. */
  anbieterNeu?: AnbieterEintrag[];
}
export const MAX_ANBIETER_NEU = 20;

export type Aktion = 'offline' | 'loeschen' | 'nur-stand' | 'stand-entfernen' | 'online';

export interface PlanZeile {
  id: string;
  code: EntscheidungsCode;
  notiz: string;
  feedback?: string;
  aktion?: Aktion;
  abgelehnt?: string; // Grund
}

/** JSON-Text prüfen. Wirft Error mit verständlicher Meldung. */
export function parseEntscheidungen(text: string): EntscheidungsJson {
  let j: any;
  try {
    j = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, ''));
  } catch {
    throw new Error('Das ist kein gültiges JSON.');
  }
  if (!j || typeof j !== 'object' || j.schema !== SCHEMA) throw new Error(`Feld "schema" muss "${SCHEMA}" sein.`);
  if (typeof j.paket !== 'string' || !j.paket) throw new Error('Feld "paket" fehlt (Paketname aus dem ZIP).');
  const anbieterNeu: AnbieterEintrag[] = [];
  if (j.anbieterNeu !== undefined) {
    if (!Array.isArray(j.anbieterNeu)) throw new Error('"anbieterNeu" muss eine Liste sein.');
    if (j.anbieterNeu.length > MAX_ANBIETER_NEU) throw new Error(`Höchstens ${MAX_ANBIETER_NEU} neue Anbieter pro Import.`);
    for (const a of j.anbieterNeu) anbieterNeu.push(pruefeEintrag(a));
  }
  if (!Array.isArray(j.entscheidungen) || (j.entscheidungen.length === 0 && !anbieterNeu.length)) throw new Error('"entscheidungen" fehlt oder ist leer.');
  if (j.entscheidungen.length > MAX_EINTRAEGE) throw new Error(`Höchstens ${MAX_EINTRAEGE} Einträge pro Import.`);
  const gesehen = new Set<string>();
  const aus: Entscheidung[] = [];
  for (const e of j.entscheidungen) {
    const id = String(e?.id ?? '');
    if (!/^\d{1,9}$/.test(id)) throw new Error(`Ungültige ID: ${id.slice(0, 20)}`);
    if (gesehen.has(id)) throw new Error(`ID ${id} kommt doppelt vor.`);
    gesehen.add(id);
    if (e.code === 'Ex' || e.code === 'ex') e.code = 'EX';
    if (!ENTSCHEIDUNGSCODES.includes(e.code)) throw new Error(`ID ${id}: unbekannter Code "${String(e.code).slice(0, 10)}".`);
    let feedback: string | undefined;
    if (e.feedback !== undefined && e.feedback !== null && String(e.feedback).trim() !== '') {
      if (typeof e.feedback !== 'string') throw new Error(`ID ${id}: "feedback" muss Text sein.`);
      if (!FEEDBACK_CODES.includes(e.code)) throw new Error(`ID ${id}: Feedback ist nur bei ${FEEDBACK_CODES.join(', ')} vorgesehen, nicht bei ${e.code}.`);
      const fbText = String(e.feedback).replace(/\r\n?/g, '\n').trim();
      feedback = fbText;
      if (fbText.length > MAX_FEEDBACK) throw new Error(`ID ${id}: Feedback ist zu lang (höchstens ${MAX_FEEDBACK} Zeichen).`);
    }
    aus.push({ id, code: e.code, notiz: typeof e.notiz === 'string' ? e.notiz.slice(0, 500) : '', ...(feedback ? { feedback } : {}) });
  }
  return { schema: SCHEMA, paket: j.paket.slice(0, 80), entscheidungen: aus, ...(anbieterNeu.length ? { anbieterNeu } : {}) };
}

export const aktionFuer = (c: EntscheidungsCode): Aktion =>
  c === 'OK' ? 'stand-entfernen' : istOfflineCode(c) ? 'offline' : LOESCH_CODES.includes(c) ? 'loeschen' : 'nur-stand';

/** Vorstufen: Löschen bzw. X nur nach diesen Codes im Stand. */
const LOESCH_NACH: Record<string, string[]> = { A3: ['A2', 'AX'], B4: ['B3', 'BX'], C2: ['C1', 'CX'] };
const X_NACH: Record<string, string[]> = { AX: ['A1', 'A2'], BX: ['B3'], CX: ['C1'] };

/** Trockenlauf: je Eintrag Aktion oder Ablehnungsgrund. Löschen nur mit Schutzbedingungen. */
export async function erstellePlan(
  j: EntscheidungsJson,
  paketIds: string[],
  stand: Stand,
  zustandVon: (id: string) => Promise<AppZustand> = (id) => leseZustand(id),
  heute = new Date(),
): Promise<PlanZeile[]> {
  const erlaubt = new Set(paketIds);
  const plan: PlanZeile[] = [];
  for (const e of j.entscheidungen) {
    const z: PlanZeile = { id: e.id, code: e.code, notiz: e.notiz ?? '', ...(e.feedback ? { feedback: e.feedback } : {}), aktion: aktionFuer(e.code) };
    if (!erlaubt.has(e.id)) {
      plan.push({ ...z, aktion: undefined, abgelehnt: 'ID steht nicht im offenen Paket' });
      continue;
    }
    const im: StandEintrag | undefined = stand.ausstehend.find((s) => s.id === e.id);
    if (e.code === 'OK' && im?.code === 'E1') z.aktion = 'online'; // falscher Verdacht: wieder online, aus der Liste
    const xg = xGrund(e.code, im);
    if (xg) {
      plan.push({ ...z, aktion: undefined, abgelehnt: xg });
      continue;
    }
    if (z.aktion === 'loeschen') {
      const grund = await loeschGrund(e.id, e.code, im, zustandVon, heute);
      if (grund) {
        plan.push({ ...z, aktion: undefined, abgelehnt: grund });
        continue;
      }
    } else if (z.aktion === 'offline' || z.aktion === 'online') {
      const zu = await zustandVon(e.id);
      if (!zu.vorhanden) {
        plan.push({ ...z, aktion: undefined, abgelehnt: 'App nicht gefunden' });
        continue;
      }
    }
    plan.push(z);
  }
  return plan;
}

async function loeschGrund(id: string, code: EntscheidungsCode, im: StandEintrag | undefined, zustandVon: (id: string) => Promise<AppZustand>, heute: Date): Promise<string | null> {
  if (code === 'E2') {
    const zu = await zustandVon(id);
    return zu.vorhanden ? null : 'App nicht gefunden (evtl. schon gelöscht)';
  }
  const vor = LOESCH_NACH[code] ?? [];
  if (!im) return `nicht im Stand mit ${vor.join('/')} eingetragen`;
  if (!vor.includes(im.code)) return `Stand-Code ${im.code} passt nicht zu ${code} (erst ${vor.join(' oder ')})`;
  const zu = await zustandVon(id);
  if (!zu.vorhanden) return 'App nicht gefunden (evtl. schon gelöscht)';
  // Nach AX/BX/CX: erneut ohne Korrektur veröffentlicht → sofort löschen erlaubt
  if (im.code.endsWith('X') && zu.veroeffentlicht) return null;
  if (!istFaellig(im, heute)) return `Frist (${im.code.endsWith('X') ? '8' : '12'} Wochen) noch nicht abgelaufen`;
  if (zu.veroeffentlicht) return `App ist wieder veröffentlicht – erst ${code[0]}X (sofort offline, 8 Wochen) oder OK`;
  if (zu.stempel !== im.stempel) return 'App wurde seit der Aktion verändert – bitte neu prüfen';
  return null;
}

function xGrund(code: EntscheidungsCode, im: StandEintrag | undefined): string | null {
  const vor = X_NACH[code];
  if (!vor) return null;
  if (!im || !vor.includes(im.code)) return `${code} nur nach ${vor.join('/')} (Stand: ${im?.code ?? 'kein Eintrag'})`;
  return null;
}

export interface ErgebnisZeile {
  id: string;
  code: EntscheidungsCode;
  ok: boolean;
  text: string;
}

/** Plan ausführen (nur nicht abgelehnte Zeilen). Schreibt am Ende den Stand in EINEM Lesen-Ändern-Schreiben. */
export async function fuehrePlanAus(
  plan: PlanZeile[],
  standId: string,
  o: { signal?: AbortSignal; fetchImpl?: typeof fetch; onFortschritt?: (t: string) => void; pauseMs?: number; heute?: Date } = {},
): Promise<ErgebnisZeile[]> {
  const heute = heuteIso(o.heute);
  const erg: ErgebnisZeile[] = [];
  const aenderungen: Array<(s: Stand) => void> = [];
  const todo = plan.filter((p) => p.aktion);
  let n = 0;
  for (const p of todo) {
    if (o.signal?.aborted) break;
    n++;
    o.onFortschritt?.(`${n} von ${todo.length}: App ${p.id} (${p.code})`);
    try {
      let stempel = 0;
      if (p.aktion === 'offline') stempel = (await offlineNehmen(p.id, o)).stempel;
      else if (p.aktion === 'online') await onlineNehmen(p.id, o);
      else if (p.aktion === 'nur-stand') stempel = (await leseZustand(p.id, { signal: o.signal, fetchImpl: o.fetchImpl })).stempel;
      else if (p.aktion === 'loeschen') await loescheApp(p.id, o);
      const id = p.id;
      const code = p.code;
      const notiz = saubereNotiz(p.notiz);
      if (p.aktion === 'offline' || p.aktion === 'nur-stand') {
        aenderungen.push((s) => {
          s.ausstehend = s.ausstehend.filter((x) => x.id !== id);
          s.ausstehend.push({ id, code: code as Code, datum: heute, stempel, ...(notiz ? { notiz } : {}) });
        });
      } else {
        aenderungen.push((s) => {
          s.ausstehend = s.ausstehend.filter((x) => x.id !== id);
        });
      }
      erg.push({ id, code, ok: true, text: p.aktion === 'offline' ? 'offline genommen' : p.aktion === 'online' ? 'wieder online, aus dem Stand entfernt' : p.aktion === 'loeschen' ? 'gelöscht' : p.aktion === 'nur-stand' ? 'im Stand vermerkt' : 'aus dem Stand entfernt' });
    } catch (e) {
      if ((e as Error).name === 'AbortError' || (e as Error).name === 'LoginNoetigFehler') throw e;
      erg.push({ id: p.id, code: p.code, ok: false, text: (e as Error).message });
      if (!(e instanceof AktionFehler)) o.onFortschritt?.(`Fehler bei ${p.id}: ${(e as Error).message}`);
    }
    if (o.pauseMs) await new Promise((r) => setTimeout(r, o.pauseMs));
  }
  if (aenderungen.length) await aendereStand(standId, (s) => aenderungen.forEach((f) => f(s)), o);
  return erg;
}
